from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from pydantic import BaseModel, Field
from ulid import ULID

from app.api.proof_room import process_case_media_evidence
from app.db.repository import utc_now_iso
from app.db.storage import restore, save
from app.errors import AppError
from app.studio.auth import StudioContext, require_role
from app.studio.claims import (
    extract_claims_from_resume,
    extract_text_from_resume_bytes,
    link_transcript_to_claims,
)
from app.studio.proof_engine import recompute_case_proof_states

router = APIRouter(tags=["studio-ability"])


class ResumeTextRequest(BaseModel):
    text: str = Field(min_length=10)
    filename: str = "resume.txt"


class ClaimPatchRequest(BaseModel):
    status: str | None = None
    text: str | None = None
    type: str | None = None
    requirement_ids: list[str] | None = None


class QuestionCreateRequest(BaseModel):
    text: str = Field(min_length=5)
    ladder: list[str] = Field(min_length=1, max_length=3)
    interview_id: str | None = None


class InterviewCreateRequest(BaseModel):
    step: str = "Round 1 Deep Dive"
    scheduled_at: str | None = None
    interviewer_ids: list[str] = Field(default_factory=list)
    question_ids: list[str] = Field(default_factory=list)


class LadderMarkRequest(BaseModel):
    question_id: str
    rung: int = Field(ge=1, le=3)


class RatingSubmitRequest(BaseModel):
    scores: dict[str, int] = Field(default_factory=dict)
    recommendation: str = Field(pattern="^(strong_yes|yes|mixed|no)$")
    notes: str = ""


class CaseStagePatchRequest(BaseModel):
    stage: str = Field(min_length=2)


async def _ensure_case_in_ws(conn: Any, case_id: str, workspace_id: str) -> dict[str, Any]:
    row = await (
        await conn.execute(
            """
            SELECT c.*, r.title AS role_title, r.requirements_json, r.recipe_json
            FROM cases c
            JOIN roles r ON r.id = c.role_id
            WHERE c.id = ? AND c.workspace_id = ?
            """,
            (case_id, workspace_id),
        )
    ).fetchone()
    if not row:
        raise AppError(
            code="case_not_found",
            message="Case not found in this workspace.",
            hint="Return to Role Atlas.",
            status_code=404,
        )
    return dict(row)


async def _load_claims_with_questions(conn: Any, case_id: str) -> list[dict[str, Any]]:
    cl_rows = await (
        await conn.execute(
            "SELECT * FROM claims WHERE case_id = ? ORDER BY created_at ASC",
            (case_id,),
        )
    ).fetchall()
    q_rows = await (
        await conn.execute(
            """
            SELECT q.* FROM questions q
            JOIN claims cl ON cl.id = q.claim_id
            WHERE cl.case_id = ?
            """,
            (case_id,),
        )
    ).fetchall()
    q_by_claim: dict[str, list[dict[str, Any]]] = {}
    for q in q_rows:
        q_by_claim.setdefault(q["claim_id"], []).append(
            {
                "id": q["id"],
                "text": q["text"],
                "ladder": json.loads(q["ladder_json"] or "[]"),
                "interview_id": q["interview_id"],
            }
        )

    out: list[dict[str, Any]] = []
    for c in cl_rows:
        out.append(
            {
                "id": c["id"],
                "case_id": c["case_id"],
                "type": c["type"],
                "text": c["text"],
                "source_sentence": c["source_sentence"],
                "requirement_ids": json.loads(c["requirement_ids_json"] or "[]"),
                "status": c["status"],
                "evidence_status": c["evidence_status"],
                "approved_by": c["approved_by"],
                "created_at": c["created_at"],
                "questions": q_by_claim.get(c["id"], []),
            }
        )
    return out


@router.post("/cases/{case_id}/resume")
async def upload_case_resume(
    request: Request,
    case_id: str,
    file: UploadFile | None = File(default=None),
    text: str | None = Form(default=None),
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    conn = ctx.repo.conn
    case = await _ensure_case_in_ws(conn, case_id, ctx.workspace.id)
    settings = request.app.state.settings

    if file is not None:
        raw = await file.read()
        fname = Path(file.filename or "resume.txt").name
        extracted = extract_text_from_resume_bytes(raw, fname)
    elif text is not None:
        extracted = text.strip()
        fname = "resume.txt"
    else:
        try:
            body = await request.json()
            req = ResumeTextRequest(**body)
            extracted = req.text.strip()
            fname = Path(req.filename).name
        except Exception as exc:
            raise AppError(
                code="invalid_resume",
                message="Provide a PDF/DOCX/TXT résumé file or text payload.",
                hint="Upload a file or paste résumé text.",
                status_code=400,
            ) from exc

    res_dir = settings.studio_dir / "cases" / case_id / "resume"
    res_dir.mkdir(parents=True, exist_ok=True)
    txt_path = res_dir / "resume.txt"
    txt_path.write_text(extracted, encoding="utf-8")
    await save(conn, txt_path)

    await conn.execute("UPDATE cases SET resume_path = ? WHERE id = ?", (str(txt_path), case_id))
    await conn.commit()
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=case_id,
        actor=ctx.user.email,
        action="resume_uploaded",
        target=fname,
    )
    return {
        "case_id": case_id,
        "ref": case["ref"],
        "chars": len(extracted),
        "resume_text": extracted,
    }


@router.get("/cases/{case_id}/claims")
async def list_case_claims(
    case_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    case = await _ensure_case_in_ws(conn, case_id, ctx.workspace.id)
    resume_text = ""
    if case.get("resume_path"):
        rp = ctx.repo.settings.studio_dir / "cases" / case_id / "resume" / "resume.txt"
        if await restore(conn, rp):
            resume_text = rp.read_text(encoding="utf-8", errors="replace")

    claims = await _load_claims_with_questions(conn, case_id)
    return {
        "case_id": case_id,
        "requirements": json.loads(case.get("requirements_json") or "[]"),
        "resume_text": resume_text,
        "claims": claims,
    }


@router.post("/cases/{case_id}/claims/extract", status_code=201)
async def extract_case_claims(
    case_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    conn = ctx.repo.conn
    case = await _ensure_case_in_ws(conn, case_id, ctx.workspace.id)
    rp = (
        ctx.repo.settings.studio_dir / "cases" / case_id / "resume" / "resume.txt"
        if case.get("resume_path")
        else None
    )
    if rp is None or not await restore(conn, rp):
        raise AppError(
            code="resume_missing",
            message="Upload or paste a résumé before extracting claims.",
            hint="Use the Upload Résumé form first.",
            status_code=400,
        )

    raw_text = rp.read_text(encoding="utf-8", errors="replace")
    reqs = json.loads(case.get("requirements_json") or "[]")
    extracted = extract_claims_from_resume(raw_text, reqs)

    # Replace any unapproved pending claims cleanly on re-extraction
    await conn.execute("DELETE FROM claims WHERE case_id = ? AND status = 'pending'", (case_id,))
    now = utc_now_iso()
    for item in extracted:
        cl_id = f"cl-{str(ULID()).lower()}"
        q_id = f"q-{str(ULID()).lower()}"
        await conn.execute(
            """
            INSERT INTO claims (
                id, case_id, type, text, source_sentence, requirement_ids_json,
                status, evidence_status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'pending', 'untested', ?)
            """,
            (
                cl_id,
                case_id,
                item["type"],
                item["text"],
                item["source_sentence"],
                json.dumps(item["requirement_ids"]),
                now,
            ),
        )
        await conn.execute(
            "INSERT INTO questions (id, claim_id, text, ladder_json) VALUES (?, ?, ?, ?)",
            (q_id, cl_id, item["default_question"], json.dumps(item["default_ladder"])),
        )
    await conn.commit()
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=case_id,
        actor=ctx.user.email,
        action="claims_extracted",
        target=f"{len(extracted)} pending",
    )
    claims = await _load_claims_with_questions(conn, case_id)
    return {"claims": claims}


@router.patch("/claims/{claim_id}")
async def patch_claim(
    claim_id: str,
    body: ClaimPatchRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    conn = ctx.repo.conn
    row = await (
        await conn.execute(
            """
            SELECT cl.*, c.workspace_id FROM claims cl
            JOIN cases c ON c.id = cl.case_id
            WHERE cl.id = ? AND c.workspace_id = ?
            """,
            (claim_id, ctx.workspace.id),
        )
    ).fetchone()
    if not row:
        raise AppError(
            code="claim_not_found",
            message="Claim not found in this workspace.",
            hint="Reload Claim Map.",
            status_code=404,
        )

    new_status = body.status if body.status in ("pending", "approved", "removed") else row["status"]
    new_text = body.text.strip() if body.text is not None else row["text"]
    new_type = body.type if body.type is not None else row["type"]
    new_reqs = (
        json.dumps(body.requirement_ids)
        if body.requirement_ids is not None
        else row["requirement_ids_json"]
    )
    approved_by = ctx.user.email if new_status == "approved" else row["approved_by"]

    await conn.execute(
        """
        UPDATE claims
        SET status = ?, text = ?, type = ?, requirement_ids_json = ?, approved_by = ?
        WHERE id = ?
        """,
        (new_status, new_text, new_type, new_reqs, approved_by, claim_id),
    )
    await conn.commit()
    return {"id": claim_id, "status": new_status, "text": new_text, "approved_by": approved_by}


@router.post("/claims/{claim_id}/questions", status_code=201)
async def add_claim_question(
    claim_id: str,
    body: QuestionCreateRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    row = await (
        await conn.execute(
            """
            SELECT cl.* FROM claims cl
            JOIN cases c ON c.id = cl.case_id
            WHERE cl.id = ? AND c.workspace_id = ?
            """,
            (claim_id, ctx.workspace.id),
        )
    ).fetchone()
    if not row:
        raise AppError(
            code="claim_not_found",
            message="Claim not found.",
            hint="Refresh Claim Map.",
            status_code=404,
        )
    if row["status"] != "approved":
        raise AppError(
            code="claim_not_approved",
            message="Approve the claim before creating interview questions for it.",
            hint="AI-suggested claims must be human-approved before use.",
            status_code=400,
        )
    qid = f"q-{str(ULID()).lower()}"
    await conn.execute(
        "INSERT INTO questions (id, claim_id, text, ladder_json, interview_id) "
        "VALUES (?, ?, ?, ?, ?)",
        (qid, claim_id, body.text.strip(), json.dumps(body.ladder), body.interview_id),
    )
    await conn.commit()
    return {
        "id": qid,
        "claim_id": claim_id,
        "text": body.text.strip(),
        "ladder": body.ladder,
        "interview_id": body.interview_id,
    }


@router.post("/cases/{case_id}/interviews", status_code=201)
async def create_interview(
    case_id: str,
    body: InterviewCreateRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    conn = ctx.repo.conn
    await _ensure_case_in_ws(conn, case_id, ctx.workspace.id)
    iid = f"iv-{str(ULID()).lower()}"
    now = utc_now_iso()
    await conn.execute(
        """
        INSERT INTO interviews (
            id, case_id, step, interviewer_ids_json, scheduled_at, status, created_at
        ) VALUES (?, ?, ?, ?, ?, 'scheduled', ?)
        """,
        (iid, case_id, body.step, json.dumps(body.interviewer_ids), body.scheduled_at, now),
    )
    # Assign only questions belonging to approved claims
    for qid in body.question_ids:
        await conn.execute(
            """
            UPDATE questions SET interview_id = ?
            WHERE id = ? AND claim_id IN (
                SELECT id FROM claims WHERE case_id = ? AND status = 'approved'
            )
            """,
            (iid, qid, case_id),
        )
    await conn.commit()
    return {"id": iid, "case_id": case_id, "step": body.step, "status": "scheduled"}


@router.get("/cases/{case_id}/interviews")
async def list_case_interviews(
    case_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    await _ensure_case_in_ws(conn, case_id, ctx.workspace.id)
    rows = await (
        await conn.execute(
            "SELECT * FROM interviews WHERE case_id = ? ORDER BY created_at DESC", (case_id,)
        )
    ).fetchall()
    return {
        "items": [
            {
                "id": r["id"],
                "case_id": r["case_id"],
                "step": r["step"],
                "scheduled_at": r["scheduled_at"],
                "status": r["status"],
                "recording_evidence_id": r["recording_evidence_id"],
            }
            for r in rows
        ]
    }


@router.get("/interviews/{interview_id}/kit")
async def get_interview_kit(
    interview_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    iv = await (
        await conn.execute(
            """
            SELECT i.*, c.ref AS case_ref, c.candidate_name, c.proof_state_json,
                   r.title AS role_title, r.requirements_json
            FROM interviews i
            JOIN cases c ON c.id = i.case_id
            JOIN roles r ON r.id = c.role_id
            WHERE i.id = ? AND c.workspace_id = ?
            """,
            (interview_id, ctx.workspace.id),
        )
    ).fetchone()
    if not iv:
        raise AppError(
            code="interview_not_found",
            message="Interview session not found.",
            hint="Open the case Ledger to schedule an interview.",
            status_code=404,
        )

    # Strictly return ONLY approved claims (unapproved AI suggestions never enter Prompter)
    cl_rows = await (
        await conn.execute(
            "SELECT * FROM claims WHERE case_id = ? AND status = 'approved' "
            "ORDER BY created_at ASC",
            (iv["case_id"],),
        )
    ).fetchall()
    q_rows = await (
        await conn.execute(
            """
            SELECT q.* FROM questions q
            JOIN claims cl ON cl.id = q.claim_id
            WHERE cl.case_id = ? AND cl.status = 'approved'
              AND (q.interview_id = ? OR q.interview_id IS NULL)
            """,
            (iv["case_id"], interview_id),
        )
    ).fetchall()
    marks_rows = await (
        await conn.execute(
            "SELECT question_id, MAX(rung) AS max_rung FROM ladder_marks "
            "WHERE interview_id = ? GROUP BY question_id",
            (interview_id,),
        )
    ).fetchall()
    marks_map = {m["question_id"]: int(m["max_rung"]) for m in marks_rows}

    rat_rows = await (
        await conn.execute(
            "SELECT * FROM ratings WHERE interview_id = ? ORDER BY submitted_at ASC",
            (interview_id,),
        )
    ).fetchall()
    # Sealed ratings hide scores/notes/recommendation until Decision Room reveal (§7.14)
    ratings_out = [
        {
            "id": r["id"],
            "user_id": r["user_id"],
            "sealed": bool(r["sealed"]),
            "submitted_at": r["submitted_at"],
            **(
                {
                    "scores": json.loads(r["scores_json"] or "{}"),
                    "recommendation": r["recommendation"],
                    "notes": r["notes"],
                }
                if not r["sealed"]
                else {"scores": None, "recommendation": None, "notes": None}
            ),
        }
        for r in rat_rows
    ]

    q_by_claim: dict[str, list[dict[str, Any]]] = {}
    for q in q_rows:
        q_by_claim.setdefault(q["claim_id"], []).append(
            {
                "id": q["id"],
                "text": q["text"],
                "ladder": json.loads(q["ladder_json"] or "[]"),
                "reached_rung": marks_map.get(q["id"]),
            }
        )

    return {
        "interview": {
            "id": iv["id"],
            "case_id": iv["case_id"],
            "case_ref": iv["case_ref"],
            "candidate_name": iv["candidate_name"],
            "role_title": iv["role_title"],
            "step": iv["step"],
            "status": iv["status"],
            "scheduled_at": iv["scheduled_at"],
            "recording_evidence_id": iv["recording_evidence_id"],
            "proof_state": json.loads(iv["proof_state_json"] or "{}"),
        },
        "requirements": json.loads(iv["requirements_json"] or "[]"),
        "approved_claims": [
            {
                "id": c["id"],
                "type": c["type"],
                "text": c["text"],
                "requirement_ids": json.loads(c["requirement_ids_json"] or "[]"),
                "evidence_status": c["evidence_status"],
                "questions": q_by_claim.get(c["id"], []),
            }
            for c in cl_rows
        ],
        "ratings": ratings_out,
    }


@router.post("/interviews/{interview_id}/marks", status_code=201)
async def record_ladder_mark(
    interview_id: str,
    body: LadderMarkRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    iv = await (
        await conn.execute(
            """
            SELECT i.case_id FROM interviews i
            JOIN cases c ON c.id = i.case_id
            WHERE i.id = ? AND c.workspace_id = ?
            """,
            (interview_id, ctx.workspace.id),
        )
    ).fetchone()
    if not iv:
        raise AppError(
            code="interview_not_found",
            message="Interview not found.",
            hint="Open Prompter from the case Ledger.",
            status_code=404,
        )
    qrow = await (
        await conn.execute("SELECT claim_id FROM questions WHERE id = ?", (body.question_id,))
    ).fetchone()
    if not qrow:
        raise AppError(
            code="question_not_found",
            message="Question not found.",
            hint="Refresh the interview kit.",
            status_code=404,
        )

    mid = f"mrk-{str(ULID()).lower()}"
    await conn.execute(
        "INSERT INTO ladder_marks (id, interview_id, question_id, rung, marked_at) "
        "VALUES (?, ?, ?, ?, ?)",
        (mid, interview_id, body.question_id, body.rung, utc_now_iso()),
    )
    new_ev_status = "supported" if body.rung >= 2 else "thin"
    await conn.execute(
        "UPDATE claims SET evidence_status = ? WHERE id = ?",
        (new_ev_status, qrow["claim_id"]),
    )
    await conn.commit()
    return {"id": mid, "rung": body.rung, "claim_evidence_status": new_ev_status}


@router.post("/interviews/{interview_id}/recording", status_code=201)
async def upload_interview_recording(
    request: Request,
    interview_id: str,
    file: UploadFile = File(...),
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    iv = await (
        await conn.execute(
            """
            SELECT i.*, c.workspace_id, c.candidate_email, c.id AS cid
            FROM interviews i
            JOIN cases c ON c.id = i.case_id
            WHERE i.id = ? AND c.workspace_id = ?
            """,
            (interview_id, ctx.workspace.id),
        )
    ).fetchone()
    if not iv:
        raise AppError(
            code="interview_not_found",
            message="Interview not found.",
            hint="Check the interview link.",
            status_code=404,
        )
    case_row = await (
        await conn.execute("SELECT * FROM cases WHERE id = ?", (iv["cid"],))
    ).fetchone()
    settings = request.app.state.settings
    registry = request.app.state.registry

    raw = await file.read()
    if not raw:
        raise AppError(
            code="empty_file",
            message="Uploaded interview recording is empty.",
            hint="Choose a recorded video/audio file.",
            status_code=400,
        )

    ev_id = f"ev-{str(ULID()).lower()}"
    ev_dir = settings.studio_dir / "cases" / iv["cid"] / "evidence" / ev_id
    ev_dir.mkdir(parents=True, exist_ok=True)
    fpath = ev_dir / Path(file.filename or "interview.webm").name
    fpath.write_bytes(raw)

    res = await process_case_media_evidence(
        conn=conn,
        settings=settings,
        registry=registry,
        case=dict(case_row),
        ev_id=ev_id,
        step=iv["step"],
        kind="interview",
        label=f"{iv['step']} Recording",
        proof="ability",
        file_path=fpath,
        captured_by=ctx.user.email,
    )

    claims = await _load_claims_with_questions(conn, iv["cid"])
    turns = await (
        await conn.execute("SELECT speaker_turns_json FROM evidence WHERE id = ?", (ev_id,))
    ).fetchone()
    seg_list = json.loads(turns["speaker_turns_json"] or "[]") if turns else []
    links = link_transcript_to_claims(seg_list, claims)
    await conn.execute(
        "UPDATE evidence SET metadata_json = ? WHERE id = ?",
        (json.dumps({"claim_links": links}), ev_id),
    )
    await conn.execute(
        "UPDATE interviews SET recording_evidence_id = ?, status = 'recorded' WHERE id = ?",
        (ev_id, interview_id),
    )
    await conn.commit()
    return {"interview_id": interview_id, "claim_links": links, **res}


@router.post("/interviews/{interview_id}/rating", status_code=201)
async def submit_sealed_rating(
    interview_id: str,
    body: RatingSubmitRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    iv = await (
        await conn.execute(
            """
            SELECT i.case_id FROM interviews i
            JOIN cases c ON c.id = i.case_id
            WHERE i.id = ? AND c.workspace_id = ?
            """,
            (interview_id, ctx.workspace.id),
        )
    ).fetchone()
    if not iv:
        raise AppError(
            code="interview_not_found",
            message="Interview not found.",
            hint="Check the interview session link.",
            status_code=404,
        )

    rid = f"rat-{str(ULID()).lower()}"
    now = utc_now_iso()
    await conn.execute(
        """
        INSERT INTO ratings (
            id, interview_id, user_id, scores_json, recommendation, notes, sealed, submitted_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)
        """,
        (
            rid,
            interview_id,
            ctx.user.id,
            json.dumps(body.scores),
            body.recommendation,
            body.notes.strip(),
            now,
        ),
    )
    await conn.execute("UPDATE interviews SET status = 'rated' WHERE id = ?", (interview_id,))
    await conn.commit()
    await recompute_case_proof_states(conn, iv["case_id"])
    return {"id": rid, "sealed": True, "submitted_at": now}


@router.patch("/cases/{case_id}/stage")
async def update_case_stage(
    case_id: str,
    body: CaseStagePatchRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    conn = ctx.repo.conn
    case = await _ensure_case_in_ws(conn, case_id, ctx.workspace.id)
    await conn.execute("UPDATE cases SET stage = ? WHERE id = ?", (body.stage.strip(), case_id))
    await conn.commit()
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=case_id,
        actor=ctx.user.email,
        action="stage_moved",
        target=f"{case['stage']} -> {body.stage.strip()}",
    )
    return {"case_id": case_id, "stage": body.stage.strip()}


@router.get("/roles/{role_id}/river")
async def get_role_river(
    role_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    rrow = await (
        await conn.execute(
            "SELECT * FROM roles WHERE id = ? AND workspace_id = ?",
            (role_id, ctx.workspace.id),
        )
    ).fetchone()
    if not rrow:
        raise AppError(
            code="role_not_found",
            message="Role not found.",
            hint="Return to Role Atlas.",
            status_code=404,
        )
    recipe = json.loads(rrow["recipe_json"] or "{}")
    stages = [s.get("name", "Stage") for s in recipe.get("steps", []) if s.get("name")]
    for default_st in ("Invited", "Proof Room", "Interview", "Decision", "Day One"):
        if default_st not in stages:
            stages.append(default_st)

    crows = await (
        await conn.execute(
            "SELECT * FROM cases WHERE role_id = ? ORDER BY created_at DESC", (role_id,)
        )
    ).fetchall()

    items: list[dict[str, Any]] = []
    target_days = int(rrow["target_days_per_stage"] or 5)
    from datetime import UTC, datetime

    now_dt = datetime.now(UTC)
    for c in crows:
        try:
            c_dt = datetime.fromisoformat(c["created_at"].replace("Z", "+00:00"))
            days_in = max(0, (now_dt - c_dt).days)
        except Exception:
            days_in = 0
        open_d = await (
            await conn.execute(
                """
                SELECT COUNT(*) FROM doubts
                WHERE case_id = ?
                  AND status IN ('RAISED', 'CHALLENGE_SENT', 'RESPONDED', 'UNDER_REVIEW')
                """,
                (c["id"],),
            )
        ).fetchone()
        items.append(
            {
                "id": c["id"],
                "ref": c["ref"],
                "candidate_name": c["candidate_name"],
                "stage": c["stage"],
                "days_in_stage": days_in,
                "stuck": days_in > target_days and c["closed_at"] is None,
                "proof_state": json.loads(c["proof_state_json"] or "{}"),
                "open_doubts_count": int(open_d[0]) if open_d else 0,
                "created_at": c["created_at"],
            }
        )

    return {
        "role": {
            "id": rrow["id"],
            "title": rrow["title"],
            "team": rrow["team"],
            "location_policy": rrow["location_policy"],
            "target_days_per_stage": target_days,
            "stages": stages,
        },
        "cases": items,
    }


@router.get("/evidence/{evidence_id}")
async def get_evidence_exhibit(
    evidence_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    ev = await (
        await conn.execute(
            """
            SELECT e.*, c.ref AS case_ref, c.candidate_name, c.delete_after, c.workspace_id
            FROM evidence e
            JOIN cases c ON c.id = e.case_id
            WHERE e.id = ? AND c.workspace_id = ?
            """,
            (evidence_id, ctx.workspace.id),
        )
    ).fetchone()
    if not ev:
        raise AppError(
            code="evidence_not_found",
            message="Evidence item not found.",
            hint="Return to the case Ledger.",
            status_code=404,
        )
    doubt_rows = await (
        await conn.execute(
            "SELECT id, type, status, reason FROM doubts WHERE case_id = ?", (ev["case_id"],)
        )
    ).fetchall()
    linked_doubts = [dict(d) for d in doubt_rows]
    audit = await ctx.repo.list_audit(workspace_id=ctx.workspace.id, case_id=ev["case_id"])

    return {
        "id": ev["id"],
        "case_id": ev["case_id"],
        "case_ref": ev["case_ref"],
        "candidate_name": ev["candidate_name"],
        "kind": ev["kind"],
        "label": ev["label"],
        "proof": ev["proof"],
        "step": ev["step"],
        "media_path": ev["media_path"],
        "quality": json.loads(ev["quality_json"] or "{}"),
        "detectors": json.loads(ev["detectors_json"] or "[]"),
        "speaker_turns": json.loads(ev["speaker_turns_json"] or "[]"),
        "metadata": json.loads(ev["metadata_json"] or "{}"),
        "captured_at": ev["captured_at"],
        "captured_by": ev["captured_by"],
        "delete_after": ev["delete_after"],
        "doubts": linked_doubts,
        "audit_log": [a.model_dump() for a in audit[:10]],
    }
