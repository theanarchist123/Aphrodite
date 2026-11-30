from __future__ import annotations

import asyncio
import base64
import io
import json
import shutil
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from fastapi.responses import FileResponse
from PIL import Image
from pydantic import BaseModel, Field
from ulid import ULID

from app.db.repository import utc_now_iso
from app.detectors.audio_detection import score_audio_windows
from app.detectors.visual import score_visual
from app.errors import AppError
from app.forensics.transcription import transcribe_audio_file
from app.hiring.embeddings import (
    extract_face_embedding,
    extract_voice_embedding,
    pack_vector,
    unpack_vector,
)
from app.hiring.id_masking import (
    consume_pending_preview,
    mask_id_image_in_memory,
    preview_to_data_url,
)
from app.hiring.matching import compare_modality_vectors
from app.pipeline.media_io import normalize_audio_wav
from app.pipeline.video_pipeline import extract_video_audio, sample_video_frames
from app.studio.auth import StudioContext, require_role
from app.studio.doubt_engine import (
    evaluate_match_to_doubt,
    format_candidate_friendly_reason,
    raise_doubt_dedup,
)
from app.studio.proof_engine import (
    check_head_turn_yaw,
    check_spoken_phrase,
    generate_presence_phrase,
    recompute_case_proof_states,
)
from app.studio.security import hash_token

router = APIRouter(tags=["proof-room-ledger"])

MAX_ID_IMAGE_BYTES = 10 * 1024 * 1024


class IdMaskJsonRequest(BaseModel):
    doc_type: str = "aadhaar"
    image_b64: str
    manual_boxes_norm: list[list[float]] | None = None
    last4: str | None = None


class IdConfirmRequest(BaseModel):
    preview_id: str
    doc_type: str = "aadhaar"
    manual_boxes_norm: list[list[float]] | None = None
    last4: str | None = None


class ProofWaiveRequest(BaseModel):
    proof: str
    reason: str = Field(min_length=4)


async def _load_active_case_for_token(request: Request, token: str) -> dict[str, Any]:
    conn = request.app.state.studio_repo.conn
    crow = await (
        await conn.execute(
            """
            SELECT c.*, r.title AS role_title, r.recipe_json
            FROM cases c
            JOIN roles r ON r.id = c.role_id
            WHERE c.passage_token_hash = ?
            """,
            (hash_token(token.strip()),),
        )
    ).fetchone()
    if not crow:
        raise AppError(
            code="invalid_passage_token",
            message="This invitation link is invalid or has expired.",
            hint="Contact the recruiter for a valid Passage link.",
            status_code=404,
        )
    return dict(crow)


async def _require_passage_consent(conn: Any, case_id: str) -> None:
    row = await (
        await conn.execute(
            "SELECT withdrawn_at FROM case_consents WHERE case_id = ?", (case_id,)
        )
    ).fetchone()
    if not row or row["withdrawn_at"] is not None:
        raise AppError(
            code="consent_required",
            message="Consent is required before uploading or processing Proof Room media.",
            hint="Complete the Consent Seal on the Invite page first.",
            status_code=403,
        )


def _decode_b64_image(raw_b64: str) -> bytes:
    payload = raw_b64.split(",", 1)[-1].strip()
    data = base64.b64decode(payload, validate=False)
    if not data or len(data) > MAX_ID_IMAGE_BYTES:
        raise AppError(
            code="invalid_image",
            message="ID image is empty or exceeds the 10 MB memory limit.",
            hint="Capture or upload a standard Aadhaar or PAN photo.",
            status_code=400,
        )
    return data


@router.get("/p/{token}/presence-phrase")
async def get_presence_phrase(request: Request, token: str):
    await _load_active_case_for_token(request, token)
    return {"phrase": generate_presence_phrase()}


@router.post("/p/{token}/id/mask")
async def mask_id_preview(request: Request, token: str, body: IdMaskJsonRequest):
    """Receive ID card image in memory ONLY (JSON/b64 never spools to disk), mask & verify."""
    case = await _load_active_case_for_token(request, token)
    conn = request.app.state.studio_repo.conn
    await _require_passage_consent(conn, case["id"])

    if body.doc_type not in ("aadhaar", "pan"):
        raise AppError(
            code="unsupported_id_type",
            message="Accepted ID documents are Aadhaar card or PAN card.",
            hint="Choose Aadhaar or PAN.",
            status_code=400,
        )

    raw_bytes = _decode_b64_image(body.image_b64)

    # Check visual synthetic detector on original RAM image cleanly
    detector_flags: list[dict[str, Any]] = []
    try:
        registry = request.app.state.registry
        settings = request.app.state.settings
        with Image.open(io.BytesIO(raw_bytes)) as im:
            vis = await asyncio.to_thread(
                score_visual, [im.convert("RGB")], registry, settings.synthetic_threshold
            )
        for d in vis.detectors:
            detector_flags.append({"id": d.id, "flagged": bool(d.flagged), "score": d.raw_score})
    except Exception:
        pass

    try:
        prv = await asyncio.to_thread(
            mask_id_image_in_memory,
            case_id=case["id"],
            doc_type=body.doc_type,
            image_bytes=raw_bytes,
            manual_boxes_norm=body.manual_boxes_norm,
            last4_override=body.last4,
            detector_flags=detector_flags,
        )
    except ValueError as exc:
        raise AppError(
            code="invalid_image",
            message=str(exc),
            hint="Upload a clear JPEG or PNG photo of your ID card.",
            status_code=400,
        ) from exc

    # Explicitly wipe raw_bytes reference so only masked preview exists in RAM
    del raw_bytes

    return {
        "preview_id": prv.preview_id,
        "doc_type": prv.doc_type,
        "preview_data_url": preview_to_data_url(prv.masked_png_bytes),
        "last4": prv.last4,
        "mask_method": prv.mask_method,
        "mask_verified": prv.mask_verified,
        "boxes_norm": prv.boxes_norm,
        "detectors": prv.detector_flags,
    }


@router.post("/p/{token}/id/confirm")
async def confirm_masked_id(request: Request, token: str, body: IdConfirmRequest):
    """Save ONLY the confirmed, verified masked copy + last 4 digits; extract face anchor."""
    case = await _load_active_case_for_token(request, token)
    studio_repo = request.app.state.studio_repo
    conn = studio_repo.conn
    settings = request.app.state.settings
    registry = request.app.state.registry
    await _require_passage_consent(conn, case["id"])

    prv = consume_pending_preview(body.preview_id, case["id"])
    if prv is None:
        raise AppError(
            code="preview_expired",
            message="ID masking preview expired or does not exist.",
            hint="Re-upload your ID card photo to generate a fresh masked preview.",
            status_code=400,
        )

    final_bytes = prv.masked_png_bytes
    final_verified = prv.mask_verified
    final_method = prv.mask_method
    final_last4 = (body.last4 or prv.last4)[-4:] if (body.last4 or prv.last4) else "----"

    # Apply any manual adjustment boxes drawn by the candidate & re-verify in RAM
    if body.manual_boxes_norm:
        adjusted = await asyncio.to_thread(
            mask_id_image_in_memory,
            case_id=case["id"],
            doc_type=prv.doc_type,
            image_bytes=prv.masked_png_bytes,
            manual_boxes_norm=body.manual_boxes_norm,
            last4_override=final_last4,
            detector_flags=prv.detector_flags,
        )
        # Drop freshly stored copy immediately
        consume_pending_preview(adjusted.preview_id, case["id"])
        final_bytes = adjusted.masked_png_bytes
        final_verified = adjusted.mask_verified
        final_method = "manual"

    if prv.doc_type == "aadhaar" and not final_verified:
        raise AppError(
            code="mask_verification_failed",
            message="We could still read part of the Aadhaar number or QR code.",
            hint="Draw black bars over any remaining digits/QR or switch to PAN card.",
            status_code=400,
        )

    id_dir = settings.studio_dir / "cases" / case["id"] / "id"
    id_dir.mkdir(parents=True, exist_ok=True)
    saved_path = id_dir / "masked_id.png"
    saved_path.write_bytes(final_bytes)

    doc_id = f"iddoc-{str(ULID()).lower()}"
    ev_id = f"ev-{str(ULID()).lower()}"
    now = utc_now_iso()

    await conn.execute("DELETE FROM id_documents WHERE case_id = ?", (case["id"],))
    await conn.execute(
        """
        INSERT INTO id_documents (
            id, case_id, type, masked_image_path, last4, mask_method, mask_verified, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            doc_id,
            case["id"],
            prv.doc_type,
            str(saved_path),
            final_last4,
            final_method,
            1 if final_verified else 0,
            now,
        ),
    )

    # Extract ID face embedding cleanly
    with Image.open(io.BytesIO(final_bytes)) as im:
        rgb_im = im.convert("RGB")
        embedder = await asyncio.to_thread(registry.ensure_face_embedder)
        q_cfg = settings.hiring_config.get("quality", {})
        face_res = await asyncio.to_thread(
            extract_face_embedding,
            [rgb_im],
            embedder,
            registry.device,
            registry.face_landmarker,
            int(q_cfg.get("min_face_width_px", 80)),
            float(q_cfg.get("min_blur_variance", 40.0)),
        )

    await conn.execute(
        """
        INSERT INTO evidence (
            id, case_id, kind, label, proof, step, media_path, quality_json,
            detectors_json, captured_at, captured_by, created_at
        ) VALUES (?, ?, 'identity_anchor', ?, 'identity', 'anchor', ?, ?, ?, ?, ?, ?)
        """,
        (
            ev_id,
            case["id"],
            f"Masked {prv.doc_type.upper()} (•••• {final_last4})",
            f"/api/cases/{case['id']}/media/id/masked_id.png",
            json.dumps({"face": face_res.quality.status}),
            json.dumps(prv.detector_flags),
            now,
            case["candidate_email"],
            now,
        ),
    )

    if face_res.vector is not None:
        await conn.execute(
            """
            INSERT INTO case_embeddings (
                id, case_id, evidence_id, modality, vector_blob, quality,
                frames_used, model_name, created_at
            ) VALUES (?, ?, ?, 'face', ?, ?, ?, 'InceptionResnetV1-vggface2', ?)
            """,
            (
                str(ULID()),
                case["id"],
                ev_id,
                pack_vector(face_res.vector),
                face_res.quality.status,
                face_res.quality.frames_used,
                now,
            ),
        )

    await studio_repo.write_audit(
        workspace_id=case["workspace_id"],
        case_id=case["id"],
        actor=case["candidate_email"],
        action="id_anchor_confirmed",
        target=f"{prv.doc_type}:****{final_last4}",
    )
    proof_state = await recompute_case_proof_states(conn, case["id"])
    return {
        "saved": True,
        "doc_id": doc_id,
        "evidence_id": ev_id,
        "last4": final_last4,
        "mask_verified": final_verified,
        "proof_state": proof_state.model_dump(),
    }


async def process_case_media_evidence(
    *,
    conn: Any,
    settings: Any,
    registry: Any,
    case: dict[str, Any],
    ev_id: str,
    step: str,
    kind: str,
    label: str,
    proof: str,
    file_path: Path,
    captured_by: str,
    expected_phrase: str | None = None,
) -> dict[str, Any]:
    """Run sensors, presence check, and anchor-first identity match on uploaded evidence."""
    ev_dir = file_path.parent
    ext = file_path.suffix.lower()
    is_image = ext in (".png", ".jpg", ".jpeg", ".webp")
    is_audio = ext in (".wav", ".mp3", ".m4a", ".ogg", ".opus")

    images: list[Image.Image] = []
    wav_path: Path | None = None

    if is_image:
        with Image.open(file_path) as im:
            images.append(im.convert("RGB"))
    elif is_audio:
        try:
            wav_path = await asyncio.to_thread(
                normalize_audio_wav, file_path, ev_dir / "audio.wav"
            )
        except Exception:
            wav_path = None
    else:
        sampled = await asyncio.to_thread(
            sample_video_frames, file_path, ev_dir / "_sampled", 16, registry.face_landmarker
        )
        images = [s.image.convert("RGB") for s in sampled]
        wav_path = await asyncio.to_thread(extract_video_audio, file_path, ev_dir / "audio.wav")

    q_cfg = settings.hiring_config.get("quality", {})
    t_cfg = settings.hiring_config.get("thresholds", {})
    detectors: list[dict[str, Any]] = []
    quality: dict[str, Any] = {}
    turns: list[dict[str, Any]] = []
    now = utc_now_iso()

    # Visual detector + Face embedding
    face_vec = None
    face_q = "unavailable"
    if images:
        vis = await asyncio.to_thread(score_visual, images, registry, settings.synthetic_threshold)
        for d in vis.detectors:
            detectors.append({"id": d.id, "flagged": bool(d.flagged), "score": d.raw_score})
        f_emb = await asyncio.to_thread(registry.ensure_face_embedder)
        f_res = await asyncio.to_thread(
            extract_face_embedding,
            images,
            f_emb,
            registry.device,
            registry.face_landmarker,
            int(q_cfg.get("min_face_width_px", 80)),
            float(q_cfg.get("min_blur_variance", 40.0)),
        )
        face_vec = f_res.vector
        face_q = f_res.quality.status
        quality["face"] = face_q
        quality["face_detail"] = f_res.quality.model_dump()

    # Audio detector + Voice embedding + Transcript
    voice_vec = None
    voice_q = "unavailable"
    transcript_text = ""
    if wav_path is not None and wav_path.exists():
        if registry.audio_model is not None:
            labels = settings.audio_labels
            v_rep = await asyncio.to_thread(
                score_audio_windows,
                wav_path,
                registry.audio_model,
                registry.audio_processor,
                registry.device,
                int(labels.get("real_index", 0)),
                int(labels.get("fake_index", 1)),
            )
            if v_rep.status == "ok" and v_rep.score is not None:
                detectors.append(
                    {
                        "id": "voice_detector",
                        "flagged": bool(v_rep.score >= 0.75),
                        "score": v_rep.score,
                    }
                )
        v_emb = await asyncio.to_thread(registry.ensure_voice_embedder)
        v_res = await asyncio.to_thread(
            extract_voice_embedding,
            wav_path,
            v_emb,
            float(q_cfg.get("min_speech_seconds", 10.0)),
        )
        voice_vec = v_res.candidate_vector
        voice_q = v_res.quality.status
        quality["voice"] = voice_q
        quality["candidate_speech_s"] = v_res.quality.candidate_speech_s
        turns = [t.model_dump() for t in v_res.turns]
        if expected_phrase:
            tr = await asyncio.to_thread(transcribe_audio_file, wav_path, registry, settings)
            transcript_text = " ".join(s.text for s in (tr.segments or []))

    # Presence check if step == presence
    presence_ok = True
    if kind in ("presence_phrase", "presence_headturn", "presence"):
        if expected_phrase and transcript_text:
            phrase_ok, recall = check_spoken_phrase(expected_phrase, transcript_text)
            quality["phrase_recall"] = recall
            if not phrase_ok:
                presence_ok = False
        if len(images) >= 2 and registry.face_landmarker is not None:
            yaw_ok, yaw_delta = check_head_turn_yaw(images, registry.face_landmarker)
            quality["yaw_delta"] = yaw_delta
            if not yaw_ok:
                presence_ok = False

    rel_media = f"/api/cases/{case['id']}/media/{ev_id}/{file_path.name}"
    await conn.execute(
        """
        INSERT INTO evidence (
            id, case_id, kind, label, proof, step, media_path, quality_json,
            detectors_json, speaker_turns_json, captured_at, captured_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            ev_id,
            case["id"],
            kind,
            label,
            proof,
            step,
            rel_media,
            json.dumps(quality),
            json.dumps(detectors),
            json.dumps(turns),
            now,
            captured_by,
            now,
        ),
    )

    for mod, vec, q_val in (("face", face_vec, face_q), ("voice", voice_vec, voice_q)):
        if vec is not None:
            await conn.execute(
                """
                INSERT INTO case_embeddings (
                    id, case_id, evidence_id, modality, vector_blob, quality,
                    model_name, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(ULID()),
                    case["id"],
                    ev_id,
                    mod,
                    pack_vector(vec),
                    q_val,
                    "InceptionResnetV1-vggface2" if mod == "face" else "speechbrain-ecapa-voxceleb",
                    now,
                ),
            )

    # Anchor-first matching (§8.9): match against prior evidence (anchor prioritized)
    prev_rows = await (
        await conn.execute(
            """
            SELECT e.evidence_id, e.modality, e.vector_blob, e.quality, ev.kind
            FROM case_embeddings e
            JOIN evidence ev ON ev.id = e.evidence_id
            WHERE e.case_id = ? AND e.evidence_id != ?
            ORDER BY CASE WHEN ev.kind IN ('identity_anchor', 'selfie') THEN 0 ELSE 1 END,
                     ev.created_at ASC
            """,
            (case["id"], ev_id),
        )
    ).fetchall()

    for mod, new_vec, new_q, m_th, mm_th in (
        (
            "face",
            face_vec,
            face_q,
            float(t_cfg.get("face_match", 0.75)),
            float(t_cfg.get("face_mismatch", 0.55)),
        ),
        (
            "voice",
            voice_vec,
            voice_q,
            float(t_cfg.get("voice_match", 0.70)),
            float(t_cfg.get("voice_mismatch", 0.45)),
        ),
    ):
        if new_vec is None:
            continue
        target = next((r for r in prev_rows if r["modality"] == mod), None)
        if target is None:
            continue
        other_vec = unpack_vector(target["vector_blob"])
        res = compare_modality_vectors(other_vec, new_vec, target["quality"], new_q, m_th, mm_th)
        if res is not None:
            await conn.execute(
                """
                INSERT INTO case_comparisons (
                    id, case_id, evidence_a_id, evidence_b_id, modality,
                    similarity, band, quality_note, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(ULID()),
                    case["id"],
                    target["evidence_id"],
                    ev_id,
                    mod,
                    res.similarity,
                    res.band,
                    res.quality_note or "",
                    now,
                ),
            )
            doubt_hit = evaluate_match_to_doubt(
                modality=mod,
                band=res.band,
                similarity=res.similarity,
                against_anchor=target["kind"] in ("identity_anchor", "selfie"),
                step_label=label,
            )
            if doubt_hit is not None:
                await raise_doubt_dedup(
                    conn,
                    case_id=case["id"],
                    workspace_id=case["workspace_id"],
                    doubt_type=doubt_hit[0],
                    raised_by=f"{mod}_matcher",
                    evidence_ids=[target["evidence_id"], ev_id],
                    reason=doubt_hit[1],
                )

    # Cross-case doppelganger check within the same workspace (§8.9)
    if face_vec is not None and face_q == "good":
        other_rows = await (
            await conn.execute(
                """
                SELECT e.case_id, e.evidence_id, e.vector_blob, c.ref AS other_ref,
                       c.candidate_name AS other_name
                FROM case_embeddings e
                JOIN cases c ON c.id = e.case_id
                WHERE c.workspace_id = ? AND e.case_id != ?
                  AND e.modality = 'face' AND e.quality = 'good'
                  AND c.closed_at IS NULL
                """,
                (case["workspace_id"], case["id"]),
            )
        ).fetchall()
        import numpy as np

        for orow in other_rows:
            ovec = unpack_vector(orow["vector_blob"])
            cos = float(np.dot(face_vec, ovec))
            if cos >= float(t_cfg.get("doppelganger_match", 0.72)):
                other_eid = orow["evidence_id"] or ""
                ev_list = [eid for eid in (ev_id, other_eid) if eid]
                await raise_doubt_dedup(
                    conn,
                    case_id=case["id"],
                    workspace_id=case["workspace_id"],
                    doubt_type="identity_shared",
                    raised_by="cross_case_matcher",
                    evidence_ids=ev_list,
                    reason=(
                        f"Face signal closely matches active case {orow['other_ref']} "
                        f"({round(cos * 100)}% similarity)."
                    ),
                )
                break

    if any(d.get("flagged") for d in detectors):
        flagged_names = ", ".join(d["id"] for d in detectors if d.get("flagged"))
        await raise_doubt_dedup(
            conn,
            case_id=case["id"],
            workspace_id=case["workspace_id"],
            doubt_type="presence_synthetic",
            raised_by="synthetic_examiner",
            evidence_ids=[ev_id],
            reason=f"Detector check in '{label}' flagged {flagged_names} for human review.",
        )

    if not presence_ok:
        await raise_doubt_dedup(
            conn,
            case_id=case["id"],
            workspace_id=case["workspace_id"],
            doubt_type="presence_failed",
            raised_by="presence_checker",
            evidence_ids=[ev_id],
            reason=f"Presence phrase or head turn in '{label}' could not be verified.",
        )

    proof_state = await recompute_case_proof_states(conn, case["id"])
    return {
        "evidence_id": ev_id,
        "quality": quality,
        "detectors": detectors,
        "proof_state": proof_state.model_dump(),
    }


@router.post("/p/{token}/room/{step}", status_code=201)
async def upload_proof_room_step(
    request: Request,
    token: str,
    step: str,
    file: UploadFile = File(...),
    kind: str = Form(default="presence_phrase"),
    label: str | None = Form(default=None),
    phrase: str | None = Form(default=None),
    upload_id: str | None = Form(default=None),
    chunk_index: int = Form(default=0),
    total_chunks: int = Form(default=1),
):
    """Chunked/resumable upload for Proof Room steps (selfie, presence, screening)."""
    case = await _load_active_case_for_token(request, token)
    studio_repo = request.app.state.studio_repo
    conn = studio_repo.conn
    settings = request.app.state.settings
    registry = request.app.state.registry
    await _require_passage_consent(conn, case["id"])

    raw = await file.read()
    if not raw:
        raise AppError(
            code="empty_file",
            message="Uploaded chunk is empty.",
            hint="Record audio or video before submitting.",
            status_code=400,
        )

    # Handle chunk assembly when total_chunks > 1
    if total_chunks > 1:
        uid = upload_id or str(ULID())
        cdir = settings.studio_dir / "chunks" / uid
        cdir.mkdir(parents=True, exist_ok=True)
        (cdir / f"part_{chunk_index:04d}").write_bytes(raw)
        parts = sorted(cdir.glob("part_*"))
        if len(parts) < total_chunks:
            return {
                "complete": False,
                "upload_id": uid,
                "received_chunks": len(parts),
                "total_chunks": total_chunks,
            }
        # Assemble cleanly
        data = b"".join(p.read_bytes() for p in parts)
        shutil.rmtree(cdir, ignore_errors=True)
    else:
        data = raw

    ev_id = f"ev-{str(ULID()).lower()}"
    ev_dir = settings.studio_dir / "cases" / case["id"] / "evidence" / ev_id
    ev_dir.mkdir(parents=True, exist_ok=True)
    orig_name = Path(file.filename or f"{step}.webm").name
    file_path = ev_dir / orig_name
    file_path.write_bytes(data)

    proof_map = {
        "anchor": "identity",
        "selfie": "identity",
        "presence": "presence",
        "screening": "ability",
    }
    proof = proof_map.get(step, "ability")
    ev_label = label or step.replace("_", " ").title()

    res = await process_case_media_evidence(
        conn=conn,
        settings=settings,
        registry=registry,
        case=case,
        ev_id=ev_id,
        step=step,
        kind=kind,
        label=ev_label,
        proof=proof,
        file_path=file_path,
        captured_by=case["candidate_email"],
        expected_phrase=phrase,
    )

    if step == "seal":
        await conn.execute(
            "UPDATE cases SET stage = 'screen' WHERE id = ? AND stage = 'proof_room'",
            (case["id"],),
        )
        await conn.commit()

    await studio_repo.write_audit(
        workspace_id=case["workspace_id"],
        case_id=case["id"],
        actor=case["candidate_email"],
        action="proof_room_step_completed",
        target=ev_id,
        detail={"step": step, "kind": kind},
    )
    return {"complete": True, **res}


@router.get("/p/{token}/journey")
async def get_passage_journey(request: Request, token: str):
    case = await _load_active_case_for_token(request, token)
    conn = request.app.state.studio_repo.conn

    ev_rows = await (
        await conn.execute(
            "SELECT id, kind, label, proof, step, created_at FROM evidence "
            "WHERE case_id = ? ORDER BY created_at ASC",
            (case["id"],),
        )
    ).fetchall()
    db_rows = await (
        await conn.execute(
            "SELECT * FROM doubts WHERE case_id = ? ORDER BY created_at DESC", (case["id"],)
        )
    ).fetchall()
    friendly_doubts = [
        {
            "id": d["id"],
            "proof": d["proof"],
            "status": d["status"],
            "message": format_candidate_friendly_reason(dict(d)),
            "created_at": d["created_at"],
        }
        for d in db_rows
    ]
    return {
        "case": {
            "id": case["id"],
            "ref": case["ref"],
            "candidate_name": case["candidate_name"],
            "role_title": case["role_title"],
            "stage": case["stage"],
            "proof_state": json.loads(case["proof_state_json"] or "{}"),
            "delete_after": case["delete_after"],
        },
        "recipe": json.loads(case["recipe_json"] or "{}"),
        "evidence": [dict(r) for r in ev_rows],
        "doubts": friendly_doubts,
    }


@router.get("/cases/{case_id}")
async def get_studio_case(
    case_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    crow = await (
        await conn.execute(
            """
            SELECT c.*, r.title AS role_title, r.requirements_json
            FROM cases c
            JOIN roles r ON r.id = c.role_id
            WHERE c.id = ? AND c.workspace_id = ?
            """,
            (case_id, ctx.workspace.id),
        )
    ).fetchone()
    if not crow:
        raise AppError(
            code="case_not_found",
            message="Case not found in this workspace.",
            hint="Return to Role Atlas or Today.",
            status_code=404,
        )

    ev_rows = await (
        await conn.execute(
            "SELECT * FROM evidence WHERE case_id = ? ORDER BY created_at ASC", (case_id,)
        )
    ).fetchall()
    db_rows = await (
        await conn.execute(
            "SELECT * FROM doubts WHERE case_id = ? ORDER BY created_at DESC", (case_id,)
        )
    ).fetchall()
    id_row = await (
        await conn.execute("SELECT * FROM id_documents WHERE case_id = ? LIMIT 1", (case_id,))
    ).fetchone()
    consent_row = await (
        await conn.execute("SELECT * FROM case_consents WHERE case_id = ?", (case_id,))
    ).fetchone()
    audit_events = await ctx.repo.list_audit(workspace_id=ctx.workspace.id, case_id=case_id)

    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=case_id,
        actor=ctx.user.email,
        action="ledger_viewed",
        target=crow["ref"],
    )

    return {
        "case": {
            "id": crow["id"],
            "workspace_id": crow["workspace_id"],
            "role_id": crow["role_id"],
            "role_title": crow["role_title"],
            "ref": crow["ref"],
            "candidate_name": crow["candidate_name"],
            "candidate_email": crow["candidate_email"],
            "stage": crow["stage"],
            "proof_state": json.loads(crow["proof_state_json"] or "{}"),
            "consent_recorded": bool(consent_row and consent_row["withdrawn_at"] is None),
            "consent_at": consent_row["recorded_at"] if consent_row else None,
            "delete_after": crow["delete_after"],
            "slim_due_at": crow["slim_due_at"],
            "slimmed_at": crow["slimmed_at"],
            "created_at": crow["created_at"],
            "closed_at": crow["closed_at"],
        },
        "id_document": {
            "id": id_row["id"],
            "type": id_row["type"],
            "last4": id_row["last4"],
            "mask_method": id_row["mask_method"],
            "mask_verified": bool(id_row["mask_verified"]),
            "masked_image_url": f"/api/cases/{case_id}/media/id/masked_id.png",
        }
        if id_row
        else None,
        "evidence": [
            {
                "id": e["id"],
                "kind": e["kind"],
                "label": e["label"],
                "proof": e["proof"],
                "step": e["step"],
                "media_path": e["media_path"],
                "quality": json.loads(e["quality_json"] or "{}"),
                "detectors": json.loads(e["detectors_json"] or "[]"),
                "speaker_turns": json.loads(e["speaker_turns_json"] or "[]"),
                "captured_at": e["captured_at"],
                "captured_by": e["captured_by"],
            }
            for e in ev_rows
        ],
        "doubts": [
            {
                "id": d["id"],
                "type": d["type"],
                "proof": d["proof"],
                "status": d["status"],
                "raised_by": d["raised_by"],
                "reason": d["reason"],
                "allowed_challenges": json.loads(d["allowed_challenges_json"] or "[]"),
                "created_at": d["created_at"],
            }
            for d in db_rows
        ],
        "audit_log": [a.model_dump() for a in audit_events],
    }


@router.get("/cases/{case_id}/media/{sub}/{filename}")
async def get_case_media(
    request: Request,
    case_id: str,
    sub: str,
    filename: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = request.app.state.studio_repo.conn
    crow = await (
        await conn.execute(
            "SELECT id FROM cases WHERE id = ? AND workspace_id = ?",
            (case_id, ctx.workspace.id),
        )
    ).fetchone()
    if not crow:
        raise AppError(
            code="case_not_found",
            message="Case not found in this workspace.",
            hint="Return to Role Atlas or Today.",
            status_code=404,
        )
    settings = request.app.state.settings
    safe_name = Path(filename).name
    if sub == "id":
        target = settings.studio_dir / "cases" / case_id / "id" / safe_name
    else:
        target = settings.studio_dir / "cases" / case_id / "evidence" / Path(sub).name / safe_name
    if not target.exists():
        raise AppError(
            code="media_not_found",
            message="Case artifact not found.",
            hint="This file may have been erased per retention policy.",
            status_code=404,
        )
    return FileResponse(target)
