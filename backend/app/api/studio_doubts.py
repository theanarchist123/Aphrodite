from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from ulid import ULID

from app.api.proof_room import _load_active_case_for_token, process_case_media_evidence
from app.db.repository import utc_now_iso
from app.errors import AppError
from app.studio.auth import StudioContext, require_role
from app.studio.doubt_engine import format_candidate_friendly_reason
from app.studio.proof_engine import recompute_case_proof_states

router = APIRouter(tags=["studio-doubts"])


class DoubtChallengeRequest(BaseModel):
    type: str = "live_call"
    deadline_hours: int = Field(default=72, ge=1, le=336)
    note: str = ""


class DoubtResolutionRequest(BaseModel):
    reason: str = Field(min_length=4)


async def _sensor_dismissal_rates(conn: Any, workspace_id: str) -> dict[str, float]:
    cutoff = (datetime.now(UTC) - timedelta(days=90)).strftime("%Y-%m-%d")
    rows = await (
        await conn.execute(
            """
            SELECT sensor, outcome, SUM(count) AS cnt
            FROM insight_events
            WHERE workspace_id = ? AND day >= ? AND sensor IS NOT NULL
              AND outcome IN ('resolved', 'dismissed', 'unresolved')
            GROUP BY sensor, outcome
            """,
            (workspace_id, cutoff),
        )
    ).fetchall()
    totals: dict[str, int] = {}
    dismissed: dict[str, int] = {}
    for r in rows:
        s = r["sensor"]
        totals[s] = totals.get(s, 0) + int(r["cnt"] or 0)
        if r["outcome"] == "dismissed":
            dismissed[s] = dismissed.get(s, 0) + int(r["cnt"] or 0)
    return {
        s: round(dismissed.get(s, 0) / tot, 3) for s, tot in totals.items() if tot > 0
    }


async def _load_challenge_for_doubt(conn: Any, doubt_id: str) -> dict[str, Any] | None:
    ch = await (
        await conn.execute(
            "SELECT * FROM challenges WHERE doubt_id = ? ORDER BY created_at DESC LIMIT 1",
            (doubt_id,),
        )
    ).fetchone()
    if not ch:
        return None
    return {
        "id": ch["id"],
        "type": ch["type"],
        "status": ch["status"],
        "deadline": ch["deadline"],
        "response_text": ch["response_text"],
        "response_evidence_id": ch["response_evidence_id"],
        "responded_at": ch["responded_at"],
    }


@router.get("/doubts")
async def list_doubts(
    status: str | None = None,
    sensor: str | None = None,
    role_id: str | None = None,
    stage: str | None = None,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    rates = await _sensor_dismissal_rates(conn, ctx.workspace.id)

    sql = """
        SELECT d.*, c.ref AS case_ref, c.candidate_name, c.stage AS case_stage,
               c.role_id, r.title AS role_title
        FROM doubts d
        JOIN cases c ON c.id = d.case_id
        JOIN roles r ON r.id = c.role_id
        WHERE c.workspace_id = ?
    """
    params: list[Any] = [ctx.workspace.id]
    if status:
        sql += " AND d.status = ?"
        params.append(status.upper())
    if sensor:
        sql += " AND d.raised_by = ?"
        params.append(sensor)
    if role_id:
        sql += " AND c.role_id = ?"
        params.append(role_id)
    if stage:
        sql += " AND c.stage = ?"
        params.append(stage)
    sql += " ORDER BY d.created_at DESC"

    rows = await (await conn.execute(sql, tuple(params))).fetchall()
    items: list[dict[str, Any]] = []
    for d in rows:
        ch = await _load_challenge_for_doubt(conn, d["id"])
        items.append(
            {
                "id": d["id"],
                "case_id": d["case_id"],
                "case_ref": d["case_ref"],
                "candidate_name": d["candidate_name"],
                "role_title": d["role_title"],
                "case_stage": d["case_stage"],
                "type": d["type"],
                "proof": d["proof"],
                "status": d["status"],
                "raised_by": d["raised_by"],
                "evidence_ids": json.loads(d["evidence_ids_json"] or "[]"),
                "allowed_challenges": json.loads(d["allowed_challenges_json"] or "[]"),
                "reason": d["reason"],
                "resolution_note": d["resolution_note"],
                "resolved_by": d["resolved_by"],
                "created_at": d["created_at"],
                "resolved_at": d["resolved_at"],
                "challenge": ch,
                "sensor_dismissal_rate": rates.get(d["raised_by"]),
            }
        )
    return {"items": items, "sensor_dismissal_rates": rates}


@router.get("/doubts/{doubt_id}")
async def get_doubt_detail(
    doubt_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    d = await (
        await conn.execute(
            """
            SELECT d.*, c.ref AS case_ref, c.candidate_name, c.workspace_id,
                   r.title AS role_title
            FROM doubts d
            JOIN cases c ON c.id = d.case_id
            JOIN roles r ON r.id = c.role_id
            WHERE d.id = ? AND c.workspace_id = ?
            """,
            (doubt_id, ctx.workspace.id),
        )
    ).fetchone()
    if not d:
        raise AppError(
            code="doubt_not_found",
            message="Doubt not found in this workspace.",
            hint="Return to Doubt Desk.",
            status_code=404,
        )

    rates = await _sensor_dismissal_rates(conn, ctx.workspace.id)
    ev_ids = json.loads(d["evidence_ids_json"] or "[]")
    evs: list[dict[str, Any]] = []
    for eid in ev_ids:
        er = await (
            await conn.execute(
                "SELECT id, case_id, kind, label, proof, step, created_at "
                "FROM evidence WHERE id = ?",
                (eid,),
            )
        ).fetchone()
        if er:
            evs.append(dict(er))

    return {
        "id": d["id"],
        "case_id": d["case_id"],
        "case_ref": d["case_ref"],
        "candidate_name": d["candidate_name"],
        "role_title": d["role_title"],
        "type": d["type"],
        "proof": d["proof"],
        "status": d["status"],
        "raised_by": d["raised_by"],
        "evidence_ids": ev_ids,
        "evidence": evs,
        "allowed_challenges": json.loads(d["allowed_challenges_json"] or "[]"),
        "reason": d["reason"],
        "candidate_preview": format_candidate_friendly_reason(dict(d)),
        "resolution_note": d["resolution_note"],
        "resolved_by": d["resolved_by"],
        "created_at": d["created_at"],
        "resolved_at": d["resolved_at"],
        "challenge": await _load_challenge_for_doubt(conn, d["id"]),
        "sensor_dismissal_rate": rates.get(d["raised_by"]),
    }


async def _get_ws_doubt(conn: Any, doubt_id: str, workspace_id: str) -> dict[str, Any]:
    row = await (
        await conn.execute(
            """
            SELECT d.*, c.candidate_email, c.candidate_name, c.ref AS case_ref,
                   r.title AS role_title, c.workspace_id
            FROM doubts d
            JOIN cases c ON c.id = d.case_id
            JOIN roles r ON r.id = c.role_id
            WHERE d.id = ? AND c.workspace_id = ?
            """,
            (doubt_id, workspace_id),
        )
    ).fetchone()
    if not row:
        raise AppError(
            code="doubt_not_found",
            message="Doubt not found in this workspace.",
            hint="Refresh Doubt Desk.",
            status_code=404,
        )
    return dict(row)


@router.post("/doubts/{doubt_id}/challenge", status_code=201)
async def send_doubt_challenge(
    request: Request,
    doubt_id: str,
    body: DoubtChallengeRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    conn = ctx.repo.conn
    d = await _get_ws_doubt(conn, doubt_id, ctx.workspace.id)
    allowed = json.loads(d["allowed_challenges_json"] or "[]")
    if allowed and body.type not in allowed:
        raise AppError(
            code="invalid_challenge_type",
            message=f"Challenge '{body.type}' is not valid for this doubt.",
            hint=f"Choose from: {', '.join(allowed)}",
            status_code=400,
        )

    ch_id = f"chg-{str(ULID()).lower()}"
    now_dt = datetime.now(UTC).replace(microsecond=0)
    now_iso = now_dt.isoformat().replace("+00:00", "Z")
    deadline_iso = (
        (now_dt + timedelta(hours=body.deadline_hours)).isoformat().replace("+00:00", "Z")
    )

    await conn.execute(
        """
        INSERT INTO challenges (id, doubt_id, type, status, deadline, response_text, created_at)
        VALUES (?, ?, ?, 'SENT', ?, ?, ?)
        """,
        (ch_id, doubt_id, body.type, deadline_iso, body.note.strip() or None, now_iso),
    )
    await conn.execute(
        "UPDATE doubts SET status = 'CHALLENGE_SENT' WHERE id = ?",
        (doubt_id,),
    )
    await conn.execute(
        """
        INSERT INTO insight_events (id, workspace_id, day, event, sensor, outcome, count)
        VALUES (?, ?, ?, 'challenge_sent', ?, 'sent', 1)
        """,
        (str(ULID()), ctx.workspace.id, now_iso[:10], d["raised_by"]),
    )
    await conn.commit()

    friendly = format_candidate_friendly_reason(d)
    email_sender = request.app.state.email_sender
    await email_sender.send(
        to_email=d["candidate_email"],
        subject=f"Quick verification clarification for {d['role_title']}",
        body_text=(
            f"Hi {d['candidate_name']},\n\n"
            f"We'd like to invite one calm follow-up check ({body.type.replace('_', ' ')}).\n"
            f"Note: {friendly}\n"
            f"Deadline: {deadline_iso}\n"
        ),
    )
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=d["case_id"],
        actor=ctx.user.email,
        action="doubt_challenge_sent",
        target=doubt_id,
        detail={"type": body.type, "deadline": deadline_iso},
    )
    return {"challenge_id": ch_id, "status": "CHALLENGE_SENT", "deadline": deadline_iso}


async def _set_doubt_outcome(
    ctx: StudioContext,
    doubt_id: str,
    new_status: str,
    event_outcome: str,
    reason: str,
) -> dict[str, Any]:
    conn = ctx.repo.conn
    d = await _get_ws_doubt(conn, doubt_id, ctx.workspace.id)
    now = utc_now_iso()
    await conn.execute(
        """
        UPDATE doubts
        SET status = ?, resolution_note = ?, resolved_by = ?, resolved_at = ?
        WHERE id = ?
        """,
        (new_status, reason.strip(), ctx.user.email, now, doubt_id),
    )
    await conn.execute(
        """
        INSERT INTO insight_events (id, workspace_id, day, event, sensor, outcome, count)
        VALUES (?, ?, ?, 'doubt_outcome', ?, ?, 1)
        """,
        (str(ULID()), ctx.workspace.id, now[:10], d["raised_by"], event_outcome),
    )
    await conn.commit()
    proof_state = await recompute_case_proof_states(conn, d["case_id"])
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=d["case_id"],
        actor=ctx.user.email,
        action=f"doubt_{event_outcome}",
        target=doubt_id,
        detail={"reason": reason.strip()},
    )
    return {
        "id": doubt_id,
        "status": new_status,
        "resolution_note": reason.strip(),
        "proof_state": proof_state.model_dump(),
    }


@router.post("/doubts/{doubt_id}/resolve")
async def resolve_doubt(
    doubt_id: str,
    body: DoubtResolutionRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    return await _set_doubt_outcome(ctx, doubt_id, "RESOLVED", "resolved", body.reason)


@router.post("/doubts/{doubt_id}/dismiss")
async def dismiss_doubt(
    doubt_id: str,
    body: DoubtResolutionRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    return await _set_doubt_outcome(ctx, doubt_id, "DISMISSED", "dismissed", body.reason)


@router.post("/doubts/{doubt_id}/unresolve")
async def unresolve_doubt(
    doubt_id: str,
    body: DoubtResolutionRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    return await _set_doubt_outcome(ctx, doubt_id, "UNRESOLVED", "unresolved", body.reason)


@router.post("/p/{token}/doubts/{doubt_id}/respond")
async def respond_challenge_room(
    request: Request,
    token: str,
    doubt_id: str,
):
    """Candidate Three Doors response (JSON note/live-call OR multipart retake upload)."""
    case = await _load_active_case_for_token(request, token)
    conn = request.app.state.studio_repo.conn
    settings = request.app.state.settings
    registry = request.app.state.registry

    d = await (
        await conn.execute(
            "SELECT * FROM doubts WHERE id = ? AND case_id = ?",
            (doubt_id, case["id"]),
        )
    ).fetchone()
    if not d:
        raise AppError(
            code="doubt_not_found",
            message="Verification clarification request not found for this Passage link.",
            hint="Return to your Path of Pearls.",
            status_code=404,
        )

    ct = (request.headers.get("content-type") or "").lower()
    door = "explanation"
    response_text = ""
    evidence_id: str | None = None

    if "multipart/form-data" in ct:
        form = await request.form()
        door = str(form.get("door") or "rerecord_presence")
        response_text = str(form.get("response_text") or "").strip()
        up = form.get("file")
        if up is not None and hasattr(up, "read"):
            raw = await up.read()
            if raw:
                ev_id = f"ev-{str(ULID()).lower()}"
                ev_dir = settings.studio_dir / "cases" / case["id"] / "evidence" / ev_id
                ev_dir.mkdir(parents=True, exist_ok=True)
                fname = Path(getattr(up, "filename", "challenge.webm") or "challenge.webm").name
                fpath = ev_dir / fname
                fpath.write_bytes(raw)
                await process_case_media_evidence(
                    conn=conn,
                    settings=settings,
                    registry=registry,
                    case=case,
                    ev_id=ev_id,
                    step="challenge_room",
                    kind=d["proof"] if d["proof"] in ("presence", "identity") else "selfie",
                    label="Challenge Room Follow-up",
                    proof=d["proof"],
                    file_path=fpath,
                    captured_by=case["candidate_email"],
                )
                evidence_id = ev_id
    else:
        body = await request.json()
        door = str(body.get("door") or "explanation")
        response_text = str(body.get("response_text") or "").strip()

    now = utc_now_iso()
    latest_ch = await (
        await conn.execute(
            "SELECT id FROM challenges WHERE doubt_id = ? ORDER BY created_at DESC LIMIT 1",
            (doubt_id,),
        )
    ).fetchone()
    if latest_ch:
        await conn.execute(
            """
            UPDATE challenges
            SET status = 'RESPONDED', response_text = ?,
                response_evidence_id = COALESCE(?, response_evidence_id),
                responded_at = ?
            WHERE id = ?
            """,
            (response_text or f"Chose door: {door}", evidence_id, now, latest_ch["id"]),
        )
    else:
        await conn.execute(
            """
            INSERT INTO challenges (
                id, doubt_id, type, status, deadline, response_text,
                response_evidence_id, created_at, responded_at
            ) VALUES (?, ?, ?, 'RESPONDED', ?, ?, ?, ?, ?)
            """,
            (
                f"chg-{str(ULID()).lower()}",
                doubt_id,
                door,
                now,
                response_text or f"Chose door: {door}",
                evidence_id,
                now,
                now,
            ),
        )

    await conn.execute("UPDATE doubts SET status = 'RESPONDED' WHERE id = ?", (doubt_id,))
    await conn.commit()
    await request.app.state.studio_repo.write_audit(
        workspace_id=case["workspace_id"],
        case_id=case["id"],
        actor=case["candidate_email"],
        action="challenge_responded",
        target=doubt_id,
        detail={"door": door},
    )
    return {
        "doubt_id": doubt_id,
        "status": "RESPONDED",
        "door": door,
        "response_evidence_id": evidence_id,
    }


@router.get("/p/{token}/doubts/{doubt_id}")
async def get_passage_doubt(request: Request, token: str, doubt_id: str):
    case = await _load_active_case_for_token(request, token)
    conn = request.app.state.studio_repo.conn
    d = await (
        await conn.execute(
            "SELECT * FROM doubts WHERE id = ? AND case_id = ?",
            (doubt_id, case["id"]),
        )
    ).fetchone()
    if not d:
        raise AppError(
            code="doubt_not_found",
            message="Clarification card not found.",
            hint="Return to your Path of Pearls.",
            status_code=404,
        )
    ch = await _load_challenge_for_doubt(conn, doubt_id)
    return {
        "id": d["id"],
        "case_ref": case["ref"],
        "role_title": case["role_title"],
        "proof": d["proof"],
        "status": d["status"],
        "message": format_candidate_friendly_reason(dict(d)),
        "allowed_challenges": json.loads(d["allowed_challenges_json"] or "[]"),
        "challenge": ch,
    }
