from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field
from ulid import ULID

from app.db.repository import utc_now_iso
from app.errors import AppError
from app.studio.seals import verify_seal_code
from app.studio.security import hash_token

router = APIRouter(tags=["public-passage"])

SAFETY_NOTICE = (
    "Real employers on Aphrodite never ask for money for interviews, "
    "training, equipment, or offers."
)


class PassageConsentRequest(BaseModel):
    method: str = "recorded_notice"
    notice_version: str = "v1"
    items: list[str] = Field(
        default_factory=lambda: [
            "identity_anchor",
            "presence_check",
            "interview_recordings",
            "30_day_retention",
        ]
    )
    withdrawn: bool = False
    device: str | None = None
    connection: str | None = None
    self_described: dict[str, Any] | None = None


class AccommodationRequest(BaseModel):
    reason: str
    preferred_alternative: str = "live_call"


async def _load_passage_case(request: Request, token: str) -> dict[str, Any]:
    conn = request.app.state.studio_repo.conn
    th = hash_token(token.strip())
    crow = await (
        await conn.execute(
            """
            SELECT c.*, r.title AS role_title, r.recipe_json, r.requirements_json,
                   w.name AS ws_name, w.domain AS ws_domain, w.domain_status AS ws_domain_status
            FROM cases c
            JOIN roles r ON r.id = c.role_id
            JOIN workspaces w ON w.id = c.workspace_id
            WHERE c.passage_token_hash = ?
            """,
            (th,),
        )
    ).fetchone()
    if not crow:
        raise AppError(
            code="invalid_passage_token",
            message="This invitation link is invalid or has been revoked.",
            hint="Check the link from your invitation email or contact the hiring team.",
            status_code=404,
        )
    return dict(crow)


@router.get("/seal/{code}")
async def check_public_seal(request: Request, code: str):
    conn = request.app.state.studio_repo.conn
    result = await verify_seal_code(conn, code)
    result["safety_notice"] = SAFETY_NOTICE
    return result


@router.get("/charter/{workspace_id}")
async def get_public_charter(request: Request, workspace_id: str):
    studio_repo = request.app.state.studio_repo
    ws = await studio_repo.get_workspace(workspace_id)
    if ws is None:
        raise AppError(
            code="workspace_not_found",
            message="Employer workspace not found.",
            hint="Verify the Hiring Charter link.",
            status_code=404,
        )
    return {
        "workspace_id": ws.id,
        "name": ws.name,
        "domain": ws.domain,
        "domain_status": ws.domain_status,
        "charter": ws.charter,
        "retention_days_after_close": 30,
        "safety_notice": SAFETY_NOTICE,
    }


@router.get("/p/{token}")
async def get_passage_landing(request: Request, token: str):
    case = await _load_passage_case(request, token)
    conn = request.app.state.studio_repo.conn

    seal_row = await (
        await conn.execute(
            "SELECT code FROM seals WHERE case_id = ? ORDER BY issued_at DESC LIMIT 1",
            (case["id"],),
        )
    ).fetchone()
    seal_info = (
        await verify_seal_code(conn, seal_row["code"])
        if seal_row
        else {"valid": False, "status": "invalid", "code": ""}
    )

    consent_row = await (
        await conn.execute(
            "SELECT * FROM case_consents WHERE case_id = ?", (case["id"],)
        )
    ).fetchone()
    consent = (
        {
            "recorded": True,
            "method": consent_row["method"],
            "notice_version": consent_row["notice_version"],
            "at": consent_row["recorded_at"],
            "withdrawn_at": consent_row["withdrawn_at"],
        }
        if consent_row
        else {"recorded": False}
    )

    recipe = json.loads(case["recipe_json"] or "{}")
    burden_minutes = sum(
        int(blk.get("minutes", 0))
        for st in recipe.get("steps", [])
        for blk in st.get("blocks", [])
        if blk.get("type") != "live_interview"
    )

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
        "workspace": {
            "id": case["workspace_id"],
            "name": case["ws_name"],
            "domain": case["ws_domain"],
            "domain_status": case["ws_domain_status"],
        },
        "seal": seal_info,
        "recipe": recipe,
        "burden_minutes": burden_minutes,
        "consent": consent,
        "safety_notice": SAFETY_NOTICE,
    }


@router.post("/p/{token}/consent")
async def post_passage_consent(
    request: Request, token: str, body: PassageConsentRequest
):
    case = await _load_passage_case(request, token)
    studio_repo = request.app.state.studio_repo
    conn = studio_repo.conn
    now = utc_now_iso()
    withdrawn_at = now if body.withdrawn else None

    await conn.execute(
        """
        INSERT INTO case_consents (
            case_id, method, notice_version, recorded_by, recorded_at,
            withdrawn_at, items_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(case_id) DO UPDATE SET
          method = excluded.method,
          notice_version = excluded.notice_version,
          recorded_at = CASE WHEN case_consents.withdrawn_at IS NULL
                                  AND excluded.withdrawn_at IS NULL
                             THEN case_consents.recorded_at ELSE excluded.recorded_at END,
          withdrawn_at = excluded.withdrawn_at,
          items_json = excluded.items_json
        """,
        (
            case["id"],
            body.method,
            body.notice_version,
            case["candidate_email"],
            now,
            withdrawn_at,
            json.dumps(body.items),
        ),
    )

    if not body.withdrawn and case["stage"] == "invited":
        await conn.execute(
            "UPDATE cases SET stage = 'proof_room', consent_id = ? WHERE id = ?",
            (case["id"], case["id"]),
        )

    if body.device or body.connection or body.self_described:
        await conn.execute(
            """
            INSERT INTO fairness_info (case_id, device, connection, self_described_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(case_id) DO UPDATE SET
              device = COALESCE(excluded.device, fairness_info.device),
              connection = COALESCE(excluded.connection, fairness_info.connection),
              self_described_json = excluded.self_described_json
            """,
            (
                case["id"],
                body.device,
                body.connection,
                json.dumps(body.self_described or {}),
                now,
            ),
        )

    await studio_repo.write_audit(
        workspace_id=case["workspace_id"],
        case_id=case["id"],
        actor=case["candidate_email"],
        action="consent_withdrawn" if body.withdrawn else "consent_recorded",
        target=case["ref"],
        detail={"method": body.method},
    )
    return await get_passage_landing(request, token)


@router.post("/p/{token}/accommodation", status_code=201)
async def request_accommodation(
    request: Request, token: str, body: AccommodationRequest
):
    if not body.reason.strip():
        raise AppError(
            code="reason_required",
            message="Please describe the adjustment or alternative format needed.",
            hint="For example: 'Screen reader user' or 'No webcam available today'.",
            status_code=400,
        )
    case = await _load_passage_case(request, token)
    studio_repo = request.app.state.studio_repo
    acc_id = f"acc-{str(ULID()).lower()}"
    now = utc_now_iso()
    await studio_repo.conn.execute(
        """
        INSERT INTO accommodations (id, case_id, reason, preferred_alternative, status, created_at)
        VALUES (?, ?, ?, ?, 'requested', ?)
        """,
        (acc_id, case["id"], body.reason.strip(), body.preferred_alternative, now),
    )
    await studio_repo.write_audit(
        workspace_id=case["workspace_id"],
        case_id=case["id"],
        actor=case["candidate_email"],
        action="accommodation_requested",
        target=case["ref"],
        detail={"alternative": body.preferred_alternative},
    )
    return {
        "id": acc_id,
        "status": "requested",
        "preferred_alternative": body.preferred_alternative,
    }
