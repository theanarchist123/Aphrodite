import asyncio
from pathlib import Path

from fastapi import APIRouter, File, Form, Request, Response, UploadFile
from fastapi.responses import FileResponse
from ulid import ULID

from app.db.repository import utc_now_iso
from app.db.storage import restore, save_tree
from app.errors import AppError
from app.hiring.consent import ensure_consent_active
from app.hiring.embeddings import unpack_vector
from app.hiring.matching import compare_modality_vectors
from app.hiring.pipeline import override_stage_speaker_cluster
from app.hiring.report import render_candidate_brief_pdf
from app.hiring.schemas import (
    AlertReviewRequest,
    CandidateCase,
    CandidateCreateRequest,
    CandidateResponseRequest,
    CandidateStatus,
    CompareResult,
    CompareSideSummary,
    ConsentCreateRequest,
    DecisionRequest,
    DoppelgangerAlertRecord,
    HiringStageKind,
    SpeakerOverrideRequest,
)
from app.hiring.service import compare_two_files
from app.pipeline.media_io import ingest_bytes
from app.pipeline.orchestrator import ScanJob

router = APIRouter(tags=["hiring"])


@router.post("/hiring/compare", response_model=CompareResult)
async def compare_uploads(
    request: Request,
    file_a: UploadFile = File(...),
    file_b: UploadFile = File(...),
):
    settings = request.app.state.settings
    registry = request.app.state.registry
    data_a = await file_a.read()
    data_b = await file_b.read()
    if not data_a or not data_b:
        raise AppError(
            code="empty_file",
            message="Both files must be non-empty.",
            hint="Upload two images, audio recordings, or video clips.",
            status_code=400,
        )

    result = await asyncio.to_thread(
        compare_two_files,
        data_a,
        file_a.filename or "stage_a",
        data_b,
        file_b.filename or "stage_b",
        registry,
        settings,
    )
    conn = request.app.state.repo.conn
    await save_tree(conn, settings.hiring_dir / "compares" / result.compare_id, comparison=True)
    if getattr(conn, "files", None):
        await conn.commit()
    return result


@router.get("/hiring/compare/{compare_id}/{side}/{filename}")
async def get_compare_media(
    request: Request,
    compare_id: str,
    side: str,
    filename: str,
):
    if side not in ("a", "b"):
        raise AppError(
            code="media_not_found",
            message="Invalid comparison side.",
            hint="Must be 'a' or 'b'.",
            status_code=404,
        )
    settings = request.app.state.settings
    safe_name = Path(filename).name
    target = settings.hiring_dir / "compares" / compare_id / side / safe_name
    if not await restore(request.app.state.repo.conn, target):
        raise AppError(
            code="media_not_found",
            message="Comparison artifact not found.",
            hint="Re-run the comparison.",
            status_code=404,
        )
    return FileResponse(target)


@router.post("/candidates", status_code=201, response_model=CandidateCase)
async def create_candidate_case(request: Request, body: CandidateCreateRequest):
    hiring_repo = request.app.state.hiring_repo
    candidate_id = str(ULID())
    ref = await hiring_repo.next_candidate_ref()
    return await hiring_repo.create_candidate(
        candidate_id=candidate_id,
        ref=ref,
        display_name=body.display_name.strip(),
        role=body.role.strip(),
        pipeline_stage=body.pipeline_stage.strip() or "Applied",
    )


@router.get("/candidates")
async def list_candidate_cases(
    request: Request,
    status: CandidateStatus | None = None,
    role: str | None = None,
    q: str | None = None,
    cursor: str | None = None,
):
    hiring_repo = request.app.state.hiring_repo
    items, next_cursor = await hiring_repo.list_candidates(
        status=status, role=role, q=q, cursor=cursor
    )
    return {"items": [c.model_dump() for c in items], "next_cursor": next_cursor}


@router.get("/candidates/{candidate_id}", response_model=CandidateCase)
async def get_candidate_case(request: Request, candidate_id: str):
    hiring_repo = request.app.state.hiring_repo
    case = await hiring_repo.get_candidate(candidate_id)
    if case is None:
        raise AppError(
            code="candidate_not_found",
            message="This candidate case could not be found.",
            hint="Check the candidate ID or return to the Hiring Board.",
            status_code=404,
        )
    return case


@router.post("/candidates/{candidate_id}/consent", response_model=CandidateCase)
async def record_candidate_consent(
    request: Request,
    candidate_id: str,
    body: ConsentCreateRequest,
):
    hiring_repo = request.app.state.hiring_repo
    case = await hiring_repo.record_consent(
        candidate_id=candidate_id,
        method=body.method,
        notice_version=body.notice_version,
        recorded_by=body.recorded_by,
        withdrawn=body.withdrawn,
    )
    if case is None:
        raise AppError(
            code="candidate_not_found",
            message="This candidate case could not be found.",
            hint="Create the candidate dossier before recording consent.",
            status_code=404,
        )
    return case


@router.post("/candidates/{candidate_id}/stages", status_code=202)
async def add_candidate_stage(
    request: Request,
    candidate_id: str,
    file: UploadFile = File(...),
    kind: HiringStageKind = Form(...),
    label: str = Form(...),
    occurred_at: str | None = Form(default=None),
    referee_name: str | None = Form(default=None),
    referee_company: str | None = Form(default=None),
    id_last4: str | None = Form(default=None),
):
    settings = request.app.state.settings
    repo = request.app.state.repo
    worker = request.app.state.worker
    hiring_repo = request.app.state.hiring_repo

    case = await hiring_repo.get_candidate(candidate_id)
    if case is None:
        raise AppError(
            code="candidate_not_found",
            message="This candidate case could not be found.",
            hint="Create the candidate dossier first.",
            status_code=404,
        )

    ensure_consent_active(case.consent)

    data = await file.read()
    if not data:
        raise AppError(
            code="empty_file",
            message="Uploaded media is empty.",
            hint="Choose a non-empty photo, video, or audio file.",
            status_code=400,
        )

    scan_id = str(ULID())
    stage_id = f"st-{str(ULID()).lower()}"
    case_number = await repo.next_case_number()
    created_at = utc_now_iso()

    prepared = ingest_bytes(
        scan_id=scan_id,
        data=data,
        filename=file.filename or "stage_upload",
        settings=settings,
        source_url=None,
    )

    await repo.create_scan(
        scan_id=scan_id,
        case_number=case_number,
        created_at=created_at,
        media=prepared.info,
    )
    await hiring_repo.create_stage(
        stage_id=stage_id,
        candidate_id=candidate_id,
        kind=kind,
        label=label.strip() or kind.replace("_", " ").title(),
        scan_id=scan_id,
        occurred_at=occurred_at,
        media_type=prepared.info.type,
        referee_name=referee_name,
        referee_company=referee_company,
        id_last4=id_last4,
    )

    worker.enqueue(
        ScanJob(
            scan_id=scan_id,
            case_number=case_number,
            created_at=created_at,
            media=prepared.info,
            scan_dir=prepared.scan_dir,
            original_path=prepared.original_path,
        )
    )

    return {"stage_id": stage_id, "scan_id": scan_id, "status": "queued"}


@router.get("/candidates/{candidate_id}/compare", response_model=CompareResult)
async def compare_candidate_stages(
    request: Request,
    candidate_id: str,
    a: str,
    b: str,
):
    settings = request.app.state.settings
    hiring_repo = request.app.state.hiring_repo
    case = await hiring_repo.get_candidate(candidate_id)
    if case is None:
        raise AppError(
            code="candidate_not_found",
            message="This candidate case could not be found.",
            hint="Return to the Hiring Board.",
            status_code=404,
        )
    stages_by_id = {s.id: s for s in case.stages}
    if a not in stages_by_id or b not in stages_by_id:
        raise AppError(
            code="stage_not_found",
            message="One or both requested stages were not found.",
            hint="Select two stages from the candidate timeline.",
            status_code=404,
        )

    sa = stages_by_id[a]
    sb = stages_by_id[b]

    t_cfg = settings.hiring_config.get("thresholds", {})
    emb_rows = await hiring_repo.get_candidate_embeddings(candidate_id)
    by_sm: dict[tuple[str, str], tuple] = {
        (er["stage_id"], er["modality"]): (
            unpack_vector(er["vector_blob"]) if er["vector_blob"] else None,
            er["quality"],
        )
        for er in emb_rows
    }

    va_f, qa_f = by_sm.get((sa.id, "face"), (None, sa.quality.face or "unavailable"))
    vb_f, qb_f = by_sm.get((sb.id, "face"), (None, sb.quality.face or "unavailable"))
    va_v, qa_v = by_sm.get((sa.id, "voice"), (None, sa.quality.voice or "unavailable"))
    vb_v, qb_v = by_sm.get((sb.id, "voice"), (None, sb.quality.voice or "unavailable"))

    face_match = compare_modality_vectors(
        va_f,
        vb_f,
        qa_f,
        qb_f,
        float(t_cfg.get("face_match", 0.75)),
        float(t_cfg.get("face_mismatch", 0.55)),
    )
    voice_match = compare_modality_vectors(
        va_v,
        vb_v,
        qa_v,
        qb_v,
        float(t_cfg.get("voice_match", 0.70)),
        float(t_cfg.get("voice_mismatch", 0.50)),
    )

    bands = [m.band for m in (face_match, voice_match) if m is not None]
    if "mismatch" in bands:
        overall = "mismatch"
        summary = "At least one modality falls below the match threshold and shows a no match."
    elif "review" in bands:
        overall = "review"
        summary = "Signal quality or borderline similarity requires human review."
    elif "match" in bands:
        overall = "match"
        summary = "Face and/or voice signals match across both selected rounds."
    else:
        overall = "unavailable"
        summary = "No shared face or voice modality is available between these two stages."

    audio_a = (
        f"/api/candidates/{candidate_id}/media/{sa.id}/audio.wav"
        if await restore(
            request.app.state.repo.conn,
            settings.hiring_dir / "candidates" / candidate_id / sa.id / "audio.wav",
        )
        else None
    )
    audio_b = (
        f"/api/candidates/{candidate_id}/media/{sb.id}/audio.wav"
        if await restore(
            request.app.state.repo.conn,
            settings.hiring_dir / "candidates" / candidate_id / sb.id / "audio.wav",
        )
        else None
    )

    return CompareResult(
        compare_id=f"{sa.id}__{sb.id}",
        side_a=CompareSideSummary(
            label=sa.label,
            filename=sa.label,
            media_type=sa.media_type or "video",
            face_quality=sa.quality.face_detail,
            voice_quality=sa.quality.voice_detail,
            best_frames=sa.frame_urls,
            audio_url=audio_a,
        ),
        side_b=CompareSideSummary(
            label=sb.label,
            filename=sb.label,
            media_type=sb.media_type or "video",
            face_quality=sb.quality.face_detail,
            voice_quality=sb.quality.voice_detail,
            best_frames=sb.frame_urls,
            audio_url=audio_b,
        ),
        face=face_match,
        voice=voice_match,
        overall_band=overall,
        summary=summary,
    )


@router.get("/candidates/{candidate_id}/media/{stage_id}/{filename}")
async def get_candidate_stage_media(
    request: Request,
    candidate_id: str,
    stage_id: str,
    filename: str,
):
    settings = request.app.state.settings
    safe_name = Path(filename).name
    stage_dir = settings.hiring_dir / "candidates" / candidate_id / stage_id
    if safe_name == "audio.wav":
        target = stage_dir / "audio.wav"
    else:
        target = stage_dir / "frames" / safe_name
    if not await restore(request.app.state.repo.conn, target):
        raise AppError(
            code="media_not_found",
            message="Stage artifact not found.",
            hint="Ensure stage processing has finished.",
            status_code=404,
        )
    return FileResponse(target)


@router.patch("/candidates/{candidate_id}/stages/{stage_id}/speaker", response_model=CandidateCase)
async def patch_stage_speaker(
    request: Request,
    candidate_id: str,
    stage_id: str,
    body: SpeakerOverrideRequest,
):
    settings = request.app.state.settings
    registry = request.app.state.registry
    hiring_repo = request.app.state.hiring_repo

    stage_row = await hiring_repo.get_stage_row(candidate_id, stage_id)
    if stage_row is None:
        raise AppError(
            code="stage_not_found",
            message="Stage not found for this candidate.",
            hint="Select a valid interview or audio stage.",
            status_code=404,
        )
    try:
        await override_stage_speaker_cluster(
            candidate_id=candidate_id,
            stage_id=stage_id,
            candidate_cluster=body.candidate_cluster,
            registry=registry,
            settings=settings,
            hiring_repo=hiring_repo,
        )
    except ValueError as exc:
        raise AppError(
            code="audio_unavailable",
            message=str(exc),
            hint="This stage does not have a saved audio recording.",
            status_code=400,
        ) from exc

    updated = await hiring_repo.get_candidate(candidate_id)
    assert updated is not None
    return updated


@router.patch(
    "/candidates/{candidate_id}/stages/{stage_id}/referee-verify",
    response_model=CandidateCase,
)
async def patch_referee_verify(
    request: Request,
    candidate_id: str,
    stage_id: str,
):
    raw = await request.json()
    verified = bool(raw.get("verified", True))
    hiring_repo = request.app.state.hiring_repo
    updated = await hiring_repo.set_referee_verified(candidate_id, stage_id, verified)
    if updated is None:
        raise AppError(
            code="stage_not_found",
            message="Stage not found for this candidate.",
            hint="Select a valid reference stage.",
            status_code=404,
        )
    return updated


@router.get("/alerts")
async def list_doppelganger_alerts(request: Request):
    hiring_repo = request.app.state.hiring_repo
    alerts, nodes = await hiring_repo.list_alerts_with_nodes()
    return {"alerts": [a.model_dump() for a in alerts], "nodes": nodes}


@router.patch("/alerts/{alert_id}", response_model=DoppelgangerAlertRecord)
async def review_doppelganger_alert(
    request: Request,
    alert_id: str,
    body: AlertReviewRequest,
):
    if not body.note.strip():
        raise AppError(
            code="note_required",
            message="A review note is required to confirm or dismiss a linked alert.",
            hint="Explain why these applications match or differ.",
            status_code=400,
        )
    hiring_repo = request.app.state.hiring_repo
    updated = await hiring_repo.review_alert(
        alert_id=alert_id,
        status=body.status,
        note=body.note,
    )
    if updated is None:
        raise AppError(
            code="alert_not_found",
            message="Linked-profile alert not found.",
            hint="Refresh the Alerts Constellation.",
            status_code=404,
        )
    return updated


@router.get("/candidates/{candidate_id}/brief.pdf")
async def export_candidate_brief_pdf(request: Request, candidate_id: str):
    hiring_repo = request.app.state.hiring_repo
    case = await hiring_repo.get_candidate(candidate_id)
    if case is None:
        raise AppError(
            code="candidate_not_found",
            message="This candidate case could not be found.",
            hint="Check the candidate ID or return to the Hiring Board.",
            status_code=404,
        )
    pdf_bytes = render_candidate_brief_pdf(case)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{case.ref}_brief.pdf"'},
    )


@router.post("/candidates/{candidate_id}/responses", response_model=CandidateCase)
async def add_candidate_finding_response(
    request: Request,
    candidate_id: str,
    body: CandidateResponseRequest,
):
    if not body.text.strip():
        raise AppError(
            code="empty_response",
            message="Response text cannot be empty.",
            hint="Provide a concise written note for this finding.",
            status_code=400,
        )
    hiring_repo = request.app.state.hiring_repo
    updated = await hiring_repo.add_candidate_response(
        candidate_id=candidate_id,
        finding_id=body.finding_id,
        text=body.text,
    )
    if updated is None:
        raise AppError(
            code="candidate_not_found",
            message="Candidate dossier not found.",
            hint="Return to the Dossier Wall.",
            status_code=404,
        )
    return updated


@router.patch("/candidates/{candidate_id}/decision", response_model=CandidateCase)
async def record_hiring_decision(
    request: Request,
    candidate_id: str,
    body: DecisionRequest,
):
    settings = request.app.state.settings
    hiring_repo = request.app.state.hiring_repo
    days = int(settings.hiring_config.get("retention_days_after_decision", 30))
    updated = await hiring_repo.record_decision(
        candidate_id=candidate_id,
        decision=body.decision,
        actor=body.actor,
        retention_days=days,
    )
    if updated is None:
        raise AppError(
            code="candidate_not_found",
            message="Candidate dossier not found.",
            hint="Return to the Dossier Wall.",
            status_code=404,
        )
    return updated


@router.delete("/candidates/{candidate_id}")
async def delete_candidate_dossier(request: Request, candidate_id: str):
    settings = request.app.state.settings
    hiring_repo = request.app.state.hiring_repo
    deleted = await hiring_repo.delete_candidate_case(
        candidate_id=candidate_id,
        hiring_dir=settings.hiring_dir,
        scans_dir=settings.scans_dir,
    )
    if not deleted:
        raise AppError(
            code="candidate_not_found",
            message="Candidate dossier not found.",
            hint="It may already have been deleted.",
            status_code=404,
        )
    return {"deleted": True, "candidate_id": candidate_id, "audit_preserved": True}


@router.get("/hiring/stats")
async def get_hiring_stats(request: Request):
    hiring_repo = request.app.state.hiring_repo
    return await hiring_repo.get_hiring_stats()
