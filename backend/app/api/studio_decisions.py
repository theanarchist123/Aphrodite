from __future__ import annotations

import asyncio
import hashlib
import io
import json
import zipfile
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np
from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from fastapi.responses import FileResponse, Response
from fpdf import FPDF
from PIL import Image
from pydantic import BaseModel, Field
from ulid import ULID

from app.api.proof_room import _load_active_case_for_token
from app.db.repository import utc_now_iso
from app.db.storage import restore, save
from app.errors import AppError
from app.hiring.embeddings import extract_face_embedding, unpack_vector
from app.hiring.matching import compare_modality_vectors
from app.studio.auth import StudioContext, require_role
from app.studio.doubt_engine import raise_doubt_dedup
from app.studio.proof_engine import recompute_case_proof_states
from app.studio.retention import schedule_case_close
from app.studio.seals import issue_workspace_seal

router = APIRouter(tags=["studio-decisions"])


class DecisionCreateRequest(BaseModel):
    outcome: str = Field(pattern="^(hire|dont_hire|hold)$")
    reason: str = Field(min_length=4)


class OfferCreateRequest(BaseModel):
    compensation: str = Field(min_length=2)
    joining_date: str  # YYYY-MM-DD
    body_text: str = Field(min_length=10)


class WithdrawOfferRequest(BaseModel):
    reason: str = "Offer withdrawn by employer."


async def _get_ws_case(conn: Any, case_id: str, workspace_id: str) -> dict[str, Any]:
    row = await (
        await conn.execute(
            """
            SELECT c.*, r.title AS role_title, r.requirements_json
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


async def _load_case_ratings(conn: Any, case_id: str) -> list[dict[str, Any]]:
    rows = await (
        await conn.execute(
            """
            SELECT r.*, i.step, u.name AS interviewer_name, u.email AS interviewer_email
            FROM ratings r
            JOIN interviews i ON i.id = r.interview_id
            LEFT JOIN users u ON u.id = r.user_id
            WHERE i.case_id = ?
            ORDER BY r.submitted_at ASC
            """,
            (case_id,),
        )
    ).fetchall()
    out: list[dict[str, Any]] = []
    for r in rows:
        sealed = bool(r["sealed"])
        out.append(
            {
                "id": r["id"],
                "interview_id": r["interview_id"],
                "step": r["step"],
                "interviewer_name": r["interviewer_name"] or r["user_id"],
                "sealed": sealed,
                "submitted_at": r["submitted_at"],
                "scores": None if sealed else json.loads(r["scores_json"] or "{}"),
                "recommendation": None if sealed else r["recommendation"],
                "notes": None if sealed else r["notes"],
            }
        )
    return out


def _compute_disagreements(ratings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Highlight rubric dimensions with a >= 2-point spread across unsealed ratings."""
    unsealed = [r for r in ratings if not r["sealed"] and isinstance(r["scores"], dict)]
    if len(unsealed) < 2:
        return []
    by_key: dict[str, list[int]] = {}
    for r in unsealed:
        for k, v in (r["scores"] or {}).items():
            if isinstance(v, (int, float)):
                by_key.setdefault(k, []).append(int(v))
    spreads: list[dict[str, Any]] = []
    for k, vals in by_key.items():
        if len(vals) >= 2 and (max(vals) - min(vals)) >= 2:
            spreads.append(
                {"key": k, "min": min(vals), "max": max(vals), "spread": max(vals) - min(vals)}
            )
    return spreads


@router.get("/cases/{case_id}/decide")
async def get_decision_room(
    case_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    conn = ctx.repo.conn
    case = await _get_ws_case(conn, case_id, ctx.workspace.id)
    ratings = await _load_case_ratings(conn, case_id)
    claims_rows = await (
        await conn.execute(
            "SELECT * FROM claims WHERE case_id = ? AND status = 'approved' "
            "ORDER BY created_at ASC",
            (case_id,),
        )
    ).fetchall()
    dec_row = await (
        await conn.execute(
            "SELECT * FROM decisions WHERE case_id = ? ORDER BY created_at DESC LIMIT 1",
            (case_id,),
        )
    ).fetchone()
    offer_row = await (
        await conn.execute(
            """
            SELECT o.*, s.code AS seal_code, s.status AS seal_status, s.doc_hash
            FROM offers o
            JOIN seals s ON s.id = o.seal_id
            WHERE o.case_id = ?
            ORDER BY o.created_at DESC LIMIT 1
            """,
            (case_id,),
        )
    ).fetchone()

    ps = json.loads(case["proof_state_json"] or "{}")
    hire_blocked = any(v in ("in_doubt", "unresolved") for v in ps.values())

    return {
        "case": {
            "id": case["id"],
            "ref": case["ref"],
            "candidate_name": case["candidate_name"],
            "role_title": case["role_title"],
            "stage": case["stage"],
            "proof_state": ps,
            "hire_blocked": hire_blocked,
            "delete_after": case["delete_after"],
            "closed_at": case["closed_at"],
        },
        "requirements": json.loads(case["requirements_json"] or "[]"),
        "claims": [
            {
                "id": c["id"],
                "type": c["type"],
                "text": c["text"],
                "requirement_ids": json.loads(c["requirement_ids_json"] or "[]"),
                "evidence_status": c["evidence_status"],
            }
            for c in claims_rows
        ],
        "ratings": ratings,
        "disagreements": _compute_disagreements(ratings),
        "decision": {
            "id": dec_row["id"],
            "outcome": dec_row["outcome"],
            "reason": dec_row["reason"],
            "decided_by": dec_row["decided_by"],
            "created_at": dec_row["created_at"],
        }
        if dec_row
        else None,
        "offer": {
            "id": offer_row["id"],
            "seal_code": offer_row["seal_code"],
            "seal_status": offer_row["seal_status"],
            "doc_hash": offer_row["doc_hash"],
            "compensation": offer_row["compensation"],
            "joining_date": offer_row["joining_date"],
            "body_text": offer_row["body_text"],
            "accepted_at": offer_row["accepted_at"],
        }
        if offer_row
        else None,
    }


@router.post("/cases/{case_id}/reveal")
async def reveal_case_ratings(
    case_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    conn = ctx.repo.conn
    await _get_ws_case(conn, case_id, ctx.workspace.id)
    await conn.execute(
        """
        UPDATE ratings SET sealed = 0
        WHERE interview_id IN (SELECT id FROM interviews WHERE case_id = ?)
        """,
        (case_id,),
    )
    await conn.commit()
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=case_id,
        actor=ctx.user.email,
        action="ratings_revealed",
        target=case_id,
    )
    ratings = await _load_case_ratings(conn, case_id)
    return {"revealed": True, "ratings": ratings, "disagreements": _compute_disagreements(ratings)}


@router.post("/cases/{case_id}/decision", status_code=201)
async def record_case_decision(
    case_id: str,
    body: DecisionCreateRequest,
    ctx: StudioContext = Depends(require_role("owner", "manager")),
):
    conn = ctx.repo.conn
    await _get_ws_case(conn, case_id, ctx.workspace.id)
    ps = await recompute_case_proof_states(conn, case_id)
    ps_dict = ps.model_dump()

    if body.outcome == "hire" and any(v in ("in_doubt", "unresolved") for v in ps_dict.values()):
        raise AppError(
            code="open_doubts_block_hire",
            message="Resolve or waive open doubts before recording a Hire decision.",
            hint="Open Doubt Desk to resolve or explain any pending doubt first.",
            status_code=400,
        )

    ratings = await _load_case_ratings(conn, case_id)
    did = f"dec-{str(ULID()).lower()}"
    now = utc_now_iso()
    await conn.execute(
        """
        INSERT INTO decisions (
            id, case_id, outcome, reason, decided_by,
            ledger_snapshot_json, ratings_snapshot_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            did,
            case_id,
            body.outcome,
            body.reason.strip(),
            ctx.user.email,
            json.dumps(ps_dict),
            json.dumps(ratings),
            now,
        ),
    )
    next_stage = (
        "Decision" if body.outcome == "hold" else ("Offer" if body.outcome == "hire" else "Closed")
    )
    await conn.execute("UPDATE cases SET stage = ? WHERE id = ?", (next_stage, case_id))
    await conn.commit()

    if body.outcome == "dont_hire":
        await schedule_case_close(conn, case_id, retention_days=30)

    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=case_id,
        actor=ctx.user.email,
        action="decision_recorded",
        target=body.outcome,
        detail={"reason": body.reason.strip()},
    )
    return {"id": did, "outcome": body.outcome, "reason": body.reason.strip(), "created_at": now}


def _render_offer_pdf(
    *,
    pdf_path: Path,
    workspace_name: str,
    domain: str,
    candidate_name: str,
    role_title: str,
    compensation: str,
    joining_date: str,
    body_text: str,
    seal_code: str,
) -> bytes:
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 18)
    pdf.cell(0, 12, f"{workspace_name} - Official Offer Letter", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", size=11)
    pdf.cell(0, 8, f"Domain: {domain} | Seal Code: {seal_code}", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(4)
    pdf.cell(0, 8, f"Candidate: {candidate_name}", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(0, 8, f"Role: {role_title}", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(0, 8, f"Compensation: {compensation}", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(0, 8, f"Joining Date: {joining_date}", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(4)
    pdf.multi_cell(0, 6, body_text)
    pdf.ln(6)
    pdf.set_font("Helvetica", "I", 10)
    pdf.cell(
        0,
        8,
        "Verify authenticity anytime at Aphrodite Seal Check using the code above.",
        new_x="LMARGIN",
        new_y="NEXT",
    )
    raw_pdf = bytes(pdf.output())
    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    pdf_path.write_bytes(raw_pdf)
    return raw_pdf


@router.post("/cases/{case_id}/offer", status_code=201)
async def create_signed_offer(
    request: Request,
    case_id: str,
    body: OfferCreateRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    conn = ctx.repo.conn
    case = await _get_ws_case(conn, case_id, ctx.workspace.id)
    settings = request.app.state.settings

    try:
        join_dt = date.fromisoformat(body.joining_date.strip())
    except ValueError as exc:
        raise AppError(
            code="invalid_joining_date",
            message="Joining date must use YYYY-MM-DD format.",
            hint="Select a valid date.",
            status_code=400,
        ) from exc

    days_away = (join_dt - datetime.now(UTC).date()).days
    if days_away > 120:
        raise AppError(
            code="joining_date_exceeds_120_days",
            message="Joining date cannot be more than 120 days from today.",
            hint="Choose a joining date within 120 days under Aphrodite retention policy.",
            status_code=400,
        )

    canon = json.dumps(
        {
            "case_id": case_id,
            "role": case["role_title"],
            "compensation": body.compensation.strip(),
            "joining_date": body.joining_date.strip(),
            "body_text": body.body_text.strip(),
        },
        sort_keys=True,
    )
    doc_hash = hashlib.sha256(canon.encode("utf-8")).hexdigest()

    seal_id, seal_code = await issue_workspace_seal(
        conn,
        settings,
        workspace_id=ctx.workspace.id,
        seal_type="offer",
        case_ref=case["ref"],
        case_id=case_id,
        candidate_name=case["candidate_name"],
        document_text=canon,
    )

    oid = f"off-{str(ULID()).lower()}"
    pdf_path = settings.studio_dir / "cases" / case_id / "offer" / "offer.pdf"
    _render_offer_pdf(
        pdf_path=pdf_path,
        workspace_name=ctx.workspace.name,
        domain=ctx.workspace.domain,
        candidate_name=case["candidate_name"],
        role_title=case["role_title"],
        compensation=body.compensation.strip(),
        joining_date=body.joining_date.strip(),
        body_text=body.body_text.strip(),
        seal_code=seal_code,
    )
    await save(conn, pdf_path)
    now = utc_now_iso()
    await conn.execute(
        """
        INSERT INTO offers (
            id, case_id, seal_id, pdf_path, body_text, compensation, joining_date, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            oid,
            case_id,
            seal_id,
            str(pdf_path),
            body.body_text.strip(),
            body.compensation.strip(),
            body.joining_date.strip(),
            now,
        ),
    )
    await conn.commit()

    await request.app.state.email_sender.send(
        to_email=case["candidate_email"],
        subject=f"Signed Offer from {ctx.workspace.name}: {case['role_title']}",
        body_text=(
            f"Hi {case['candidate_name']},\n\n"
            f"Your signed offer for {case['role_title']} is ready.\n"
            f"Seal Code: {seal_code}\nJoining Date: {body.joining_date.strip()}\n"
        ),
    )
    return {
        "id": oid,
        "seal_id": seal_id,
        "seal_code": seal_code,
        "doc_hash": doc_hash,
        "joining_date": body.joining_date.strip(),
        "compensation": body.compensation.strip(),
    }


@router.post("/offers/{offer_id}/withdraw")
async def withdraw_offer(
    offer_id: str,
    body: WithdrawOfferRequest,
    ctx: StudioContext = Depends(require_role("owner", "manager")),
):
    conn = ctx.repo.conn
    orow = await (
        await conn.execute(
            """
            SELECT o.*, c.workspace_id, c.id AS cid
            FROM offers o
            JOIN cases c ON c.id = o.case_id
            WHERE o.id = ? AND c.workspace_id = ?
            """,
            (offer_id, ctx.workspace.id),
        )
    ).fetchone()
    if not orow:
        raise AppError(
            code="offer_not_found",
            message="Offer not found in this workspace.",
            hint="Refresh Offer Composer.",
            status_code=404,
        )
    now = utc_now_iso()
    await conn.execute(
        "UPDATE seals SET status = 'withdrawn', withdrawn_at = ? WHERE id = ?",
        (now, orow["seal_id"]),
    )
    await conn.commit()
    del_iso = await schedule_case_close(conn, orow["cid"], retention_days=30)
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=orow["cid"],
        actor=ctx.user.email,
        action="offer_withdrawn",
        target=offer_id,
        detail={"reason": body.reason},
    )
    return {"withdrawn": True, "withdrawn_at": now, "delete_after": del_iso}


@router.get("/p/{token}/offer")
async def get_passage_offer(request: Request, token: str):
    case = await _load_active_case_for_token(request, token)
    conn = request.app.state.studio_repo.conn
    row = await (
        await conn.execute(
            """
            SELECT o.*, s.code AS seal_code, s.status AS seal_status, s.doc_hash,
                   w.name AS workspace_name, w.domain, w.domain_status
            FROM offers o
            JOIN seals s ON s.id = o.seal_id
            JOIN workspaces w ON w.id = s.workspace_id
            WHERE o.case_id = ?
            ORDER BY o.created_at DESC LIMIT 1
            """,
            (case["id"],),
        )
    ).fetchone()
    if not row:
        return {"offer": None}
    return {
        "offer": {
            "id": row["id"],
            "role_title": case["role_title"],
            "compensation": row["compensation"],
            "joining_date": row["joining_date"],
            "body_text": row["body_text"],
            "accepted_at": row["accepted_at"],
            "seal": {
                "valid": row["seal_status"] == "active",
                "status": row["seal_status"],
                "code": row["seal_code"],
                "workspace_name": row["workspace_name"],
                "domain": row["domain"],
                "domain_status": row["domain_status"],
                "document_type": "offer",
                "doc_hash": row["doc_hash"],
            },
        }
    }


@router.post("/p/{token}/offer/accept")
async def accept_passage_offer(request: Request, token: str):
    case = await _load_active_case_for_token(request, token)
    conn = request.app.state.studio_repo.conn
    orow = await (
        await conn.execute(
            "SELECT * FROM offers WHERE case_id = ? ORDER BY created_at DESC LIMIT 1",
            (case["id"],),
        )
    ).fetchone()
    if not orow:
        raise AppError(
            code="offer_not_found",
            message="No active offer exists for this invitation.",
            hint="Wait for the hiring manager to send your offer letter.",
            status_code=404,
        )

    now_dt = datetime.now(UTC).replace(microsecond=0)
    now_iso = now_dt.isoformat().replace("+00:00", "Z")
    join_dt = date.fromisoformat(orow["joining_date"])
    days_until_join = (join_dt - now_dt.date()).days

    slim_due_iso: str | None = None
    if days_until_join > 30:
        slim_due_iso = (now_dt + timedelta(days=30)).isoformat().replace("+00:00", "Z")
    del_dt = datetime.combine(join_dt, datetime.min.time(), tzinfo=UTC) + timedelta(days=30)
    del_iso = del_dt.isoformat().replace("+00:00", "Z")

    await conn.execute(
        "UPDATE offers SET accepted_at = ? WHERE id = ?",
        (now_iso, orow["id"]),
    )
    await conn.execute(
        "UPDATE cases SET stage = 'Day One', slim_due_at = ?, delete_after = ? WHERE id = ?",
        (slim_due_iso, del_iso, case["id"]),
    )
    await conn.commit()
    return {
        "accepted": True,
        "accepted_at": now_iso,
        "slim_due_at": slim_due_iso,
        "delete_after": del_iso,
    }


@router.post("/cases/{case_id}/day-one")
async def day_one_handover_gate(
    request: Request,
    case_id: str,
    file: UploadFile | None = File(default=None),
    mode: str = Form(default="camera_match"),
    note: str = Form(default=""),
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    """Handover Gate: compares Day One live capture against Day One Capsule anchor."""
    conn = ctx.repo.conn
    case = await _get_ws_case(conn, case_id, ctx.workspace.id)
    settings = request.app.state.settings
    registry = request.app.state.registry
    t_cfg = settings.hiring_config.get("thresholds", {})
    q_cfg = settings.hiring_config.get("quality", {})

    matched = False
    similarity: float | None = None
    band = "unavailable"

    if mode == "in_person_verified":
        if len(note.strip()) < 4:
            raise AppError(
                code="note_required",
                message="Describe the in-person ID check briefly before opening the Gate.",
                hint="Write at least 4 characters (e.g. 'Checked ID in reception').",
                status_code=400,
            )
        matched = True
        band = "match"
    elif file is not None:
        raw = await file.read()
        with Image.open(io.BytesIO(raw)) as im:
            rgb = im.convert("RGB")
        embedder = await asyncio.to_thread(registry.ensure_face_embedder)
        f_res = await asyncio.to_thread(
            extract_face_embedding,
            [rgb],
            embedder,
            registry.device,
            registry.face_landmarker,
            int(q_cfg.get("min_face_width_px", 80)),
            float(q_cfg.get("min_blur_variance", 40.0)),
        )
        anchor_row = await (
            await conn.execute(
                """
                SELECT ce.vector_blob, ce.quality
                FROM case_embeddings ce
                JOIN evidence ev ON ev.id = ce.evidence_id
                WHERE ce.case_id = ? AND ce.modality = 'face'
                ORDER BY CASE WHEN ev.kind IN ('identity_anchor', 'selfie') THEN 0 ELSE 1 END,
                         ev.created_at DESC
                LIMIT 1
                """,
                (case_id,),
            )
        ).fetchone()
        if anchor_row and f_res.vector is not None:
            anchor_vec = unpack_vector(anchor_row["vector_blob"])
            cmp_res = compare_modality_vectors(
                anchor_vec,
                f_res.vector,
                anchor_row["quality"],
                f_res.quality.status,
                float(t_cfg.get("face_match", 0.75)),
                float(t_cfg.get("face_mismatch", 0.55)),
            )
            if cmp_res is not None:
                similarity = cmp_res.similarity
                band = cmp_res.band
                matched = band == "match"
            elif np.dot(anchor_vec, f_res.vector) >= float(t_cfg.get("face_match", 0.75)):
                similarity = float(np.dot(anchor_vec, f_res.vector))
                band = "match"
                matched = True

    if matched:
        ev_id = f"ev-{str(ULID()).lower()}"
        now = utc_now_iso()
        await conn.execute(
            """
            INSERT INTO evidence (
                id, case_id, kind, label, proof, step, quality_json, detectors_json,
                captured_at, captured_by, created_at
            ) VALUES (?, ?, 'day_one_check', 'Day One Handover Gate', 'handover', 'day_one',
                      ?, '[]', ?, ?, ?)
            """,
            (
                ev_id,
                case_id,
                json.dumps({"band": band, "similarity": similarity}),
                now,
                ctx.user.email,
                now,
            ),
        )
        await conn.execute("UPDATE cases SET stage = 'Hired' WHERE id = ?", (case_id,))
        await conn.commit()
        ps = await recompute_case_proof_states(conn, case_id)
        del_iso = await schedule_case_close(conn, case_id, retention_days=30)
        await ctx.repo.write_audit(
            workspace_id=ctx.workspace.id,
            case_id=case_id,
            actor=ctx.user.email,
            action="day_one_gate_opened",
            target=ev_id,
        )
        return {
            "gate_open": True,
            "band": band,
            "similarity": similarity,
            "proof_state": ps.model_dump(),
            "delete_after": del_iso,
        }

    # Gate stays shut cleanly & offers ID check guidance
    if band == "mismatch":
        await raise_doubt_dedup(
            conn,
            case_id=case_id,
            workspace_id=case["workspace_id"],
            doubt_type="identity_handover_mismatch",
            raised_by="handover_gate",
            evidence_ids=[],
            reason=(
                "Day One capture did not match earlier anchor cleanly. "
                "Confirm in person against the ID document."
            ),
        )
        await recompute_case_proof_states(conn, case_id)

    return {
        "gate_open": False,
        "band": band,
        "similarity": similarity,
        "guidance": "Confirm in person against the ID document.",
    }


@router.get("/p/{token}/data")
async def get_passage_data_inventory(request: Request, token: str):
    case = await _load_active_case_for_token(request, token)
    conn = request.app.state.studio_repo.conn
    ev_rows = await (
        await conn.execute(
            "SELECT id, kind, label, proof, created_at FROM evidence WHERE case_id = ?",
            (case["id"],),
        )
    ).fetchall()
    id_row = await (
        await conn.execute(
            "SELECT type, last4, mask_method, mask_verified FROM id_documents WHERE case_id = ?",
            (case["id"],),
        )
    ).fetchone()
    consent = await (
        await conn.execute("SELECT * FROM case_consents WHERE case_id = ?", (case["id"],))
    ).fetchone()
    return {
        "case": {
            "id": case["id"],
            "ref": case["ref"],
            "candidate_name": case["candidate_name"],
            "role_title": case["role_title"],
            "slim_due_at": case["slim_due_at"],
            "slimmed_at": case["slimmed_at"],
            "delete_after": case["delete_after"],
            "closed_at": case["closed_at"],
        },
        "consent": {
            "recorded": bool(consent and consent["withdrawn_at"] is None),
            "recorded_at": consent["recorded_at"] if consent else None,
            "withdrawn_at": consent["withdrawn_at"] if consent else None,
        },
        "id_document": dict(id_row) if id_row else None,
        "evidence": [dict(r) for r in ev_rows],
    }


@router.get("/p/{token}/data/export.zip")
async def export_passage_data_zip(request: Request, token: str):
    case = await _load_active_case_for_token(request, token)
    conn = request.app.state.studio_repo.conn
    settings = request.app.state.settings

    ev_rows = await (
        await conn.execute("SELECT * FROM evidence WHERE case_id = ?", (case["id"],))
    ).fetchall()
    summary = {
        "ref": case["ref"],
        "candidate_name": case["candidate_name"],
        "role_title": case["role_title"],
        "proof_state": json.loads(case["proof_state_json"] or "{}"),
        "evidence": [
            {"id": e["id"], "kind": e["kind"], "label": e["label"], "created_at": e["created_at"]}
            for e in ev_rows
        ],
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("ledger.json", json.dumps(summary, indent=2))
        masked_id = settings.studio_dir / "cases" / case["id"] / "id" / "masked_id.png"
        if await restore(conn, masked_id):
            zf.write(masked_id, arcname="masked_id.png")
    return Response(
        content=buf.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{case["ref"]}_data.zip"'},
    )


@router.post("/p/{token}/data/delete")
async def request_passage_deletion(request: Request, token: str):
    case = await _load_active_case_for_token(request, token)
    conn = request.app.state.studio_repo.conn
    now_dt = datetime.now(UTC).replace(microsecond=0)
    now_iso = now_dt.isoformat().replace("+00:00", "Z")
    del_iso = (now_dt + timedelta(hours=24)).isoformat().replace("+00:00", "Z")

    await conn.execute(
        "UPDATE case_consents SET withdrawn_at = ? WHERE case_id = ?",
        (now_iso, case["id"]),
    )
    await conn.execute(
        "UPDATE cases SET closed_at = COALESCE(closed_at, ?), delete_after = ? WHERE id = ?",
        (now_iso, del_iso, case["id"]),
    )
    await conn.commit()
    return {"withdrawn_at": now_iso, "delete_after": del_iso}


@router.get("/cases/{case_id}/offer/pdf")
async def download_offer_pdf(
    request: Request,
    case_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    await _get_ws_case(ctx.repo.conn, case_id, ctx.workspace.id)
    pdf_path = request.app.state.settings.studio_dir / "cases" / case_id / "offer" / "offer.pdf"
    if not await restore(ctx.repo.conn, pdf_path):
        raise AppError(
            code="offer_not_found",
            message="Signed offer PDF not found.",
            hint="Compose and sign an offer first.",
            status_code=404,
        )
    return FileResponse(pdf_path, media_type="application/pdf", filename=f"{case_id}_offer.pdf")
