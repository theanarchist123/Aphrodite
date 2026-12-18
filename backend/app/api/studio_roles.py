from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from ulid import ULID

from app.db.repository import utc_now_iso
from app.errors import AppError
from app.studio.auth import StudioContext, require_role
from app.studio.seals import initials_from_name, issue_workspace_seal
from app.studio.security import generate_ed25519_keypair, generate_token, hash_token
from app.studio.templates import ROLE_TEMPLATES

router = APIRouter(tags=["studio-roles"])


class RoleCreateRequest(BaseModel):
    title: str
    team: str = "Engineering"
    location_policy: str = "Remote"
    status: str = "open"
    requirements: list[dict[str, Any]] = Field(default_factory=list)
    recipe: dict[str, Any] = Field(default_factory=dict)
    target_days_per_stage: int = Field(default=5, ge=1, le=60)


class RolePatchRequest(BaseModel):
    title: str | None = None
    team: str | None = None
    location_policy: str | None = None
    status: str | None = None
    requirements: list[dict[str, Any]] | None = None
    recipe: dict[str, Any] | None = None
    target_days_per_stage: int | None = Field(default=None, ge=1, le=60)


class InviteCreateRequest(BaseModel):
    candidate_name: str
    candidate_email: str


class DomainVerifyRequest(BaseModel):
    method: str = "dns"
    simulate_confirm: bool = False


def _recipe_burden_minutes(recipe: dict[str, Any]) -> int:
    total = 0
    for step in recipe.get("steps", []):
        for blk in step.get("blocks", []):
            if blk.get("type") != "live_interview":
                total += int(blk.get("minutes", 0))
    return total


def _serialize_role(row: Any, cand_count: int = 0, doubt_count: int = 0) -> dict[str, Any]:
    reqs = json.loads(row["requirements_json"] or "[]")
    recipe = json.loads(row["recipe_json"] or "{}")
    return {
        "id": row["id"],
        "workspace_id": row["workspace_id"],
        "title": row["title"],
        "team": row["team"],
        "location_policy": row["location_policy"],
        "status": row["status"],
        "requirements": reqs,
        "recipe": recipe,
        "target_days_per_stage": row["target_days_per_stage"],
        "created_at": row["created_at"],
        "candidates_count": cand_count,
        "open_doubts_count": doubt_count,
        "burden_minutes": _recipe_burden_minutes(recipe),
    }


@router.get("/recipe-templates")
async def get_recipe_templates():
    return {"items": ROLE_TEMPLATES}


@router.get("/roles")
async def list_roles(
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    rows = await (
        await ctx.repo.conn.execute(
            "SELECT * FROM roles WHERE workspace_id = ? ORDER BY created_at DESC",
            (ctx.workspace.id,),
        )
    ).fetchall()
    out = []
    for r in rows:
        cc = (
            await (
                await ctx.repo.conn.execute(
                    "SELECT COUNT(*) AS c FROM cases WHERE role_id = ?", (r["id"],)
                )
            ).fetchone()
        )["c"]
        dc = (
            await (
                await ctx.repo.conn.execute(
                    """
                    SELECT COUNT(*) AS c FROM doubts d
                    JOIN cases c ON c.id = d.case_id
                    WHERE c.role_id = ? AND d.status IN ('RAISED', 'CHALLENGE_SENT', 'RESPONDED')
                    """,
                    (r["id"],),
                )
            ).fetchone()
        )["c"]
        out.append(_serialize_role(r, int(cc), int(dc)))
    return {"items": out}


@router.post("/roles", status_code=201)
async def create_role(
    body: RoleCreateRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    if not body.title.strip():
        raise AppError(
            code="invalid_role",
            message="Role title cannot be empty.",
            hint="Enter a title such as Backend Engineer.",
            status_code=400,
        )
    role_id = f"role-{str(ULID()).lower()}"
    now = utc_now_iso()
    await ctx.repo.conn.execute(
        """
        INSERT INTO roles (
            id, workspace_id, title, team, location_policy, status,
            requirements_json, recipe_json, target_days_per_stage, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            role_id,
            ctx.workspace.id,
            body.title.strip(),
            body.team.strip() or "Engineering",
            body.location_policy.strip() or "Remote",
            body.status,
            json.dumps(body.requirements),
            json.dumps(body.recipe or {"steps": []}),
            body.target_days_per_stage,
            now,
        ),
    )
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=None,
        actor=ctx.user.email,
        action="role_created",
        target=role_id,
        detail={"title": body.title.strip()},
    )
    row = await (
        await ctx.repo.conn.execute("SELECT * FROM roles WHERE id = ?", (role_id,))
    ).fetchone()
    return _serialize_role(row)


@router.get("/roles/{role_id}")
async def get_role(
    role_id: str,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    row = await (
        await ctx.repo.conn.execute(
            "SELECT * FROM roles WHERE id = ? AND workspace_id = ?",
            (role_id, ctx.workspace.id),
        )
    ).fetchone()
    if not row:
        raise AppError(
            code="role_not_found",
            message="Role not found in this workspace.",
            hint="Return to Role Atlas.",
            status_code=404,
        )
    return _serialize_role(row)


@router.patch("/roles/{role_id}")
async def patch_role(
    role_id: str,
    body: RolePatchRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    row = await (
        await ctx.repo.conn.execute(
            "SELECT * FROM roles WHERE id = ? AND workspace_id = ?",
            (role_id, ctx.workspace.id),
        )
    ).fetchone()
    if not row:
        raise AppError(
            code="role_not_found",
            message="Role not found in this workspace.",
            hint="Check the role ID.",
            status_code=404,
        )
    await ctx.repo.conn.execute(
        """
        UPDATE roles
        SET title = ?, team = ?, location_policy = ?, status = ?,
            requirements_json = ?, recipe_json = ?, target_days_per_stage = ?
        WHERE id = ?
        """,
        (
            body.title.strip() if body.title else row["title"],
            body.team.strip() if body.team else row["team"],
            body.location_policy.strip() if body.location_policy else row["location_policy"],
            body.status or row["status"],
            json.dumps(body.requirements)
            if body.requirements is not None
            else row["requirements_json"],
            json.dumps(body.recipe) if body.recipe is not None else row["recipe_json"],
            body.target_days_per_stage or row["target_days_per_stage"],
            role_id,
        ),
    )
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=None,
        actor=ctx.user.email,
        action="role_updated",
        target=role_id,
    )
    updated = await (
        await ctx.repo.conn.execute("SELECT * FROM roles WHERE id = ?", (role_id,))
    ).fetchone()
    return _serialize_role(updated)


@router.post("/roles/{role_id}/invites", status_code=201)
async def create_role_invite(
    request: Request,
    role_id: str,
    body: InviteCreateRequest,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    role_row = await (
        await ctx.repo.conn.execute(
            "SELECT * FROM roles WHERE id = ? AND workspace_id = ?",
            (role_id, ctx.workspace.id),
        )
    ).fetchone()
    if not role_row:
        raise AppError(
            code="role_not_found",
            message="Role not found in this workspace.",
            hint="Select a role from Role Atlas.",
            status_code=404,
        )
    if not body.candidate_name.strip() or "@" not in body.candidate_email:
        raise AppError(
            code="invalid_candidate",
            message="Candidate name and valid email are required.",
            hint="Provide full name and email to send a signed invitation.",
            status_code=400,
        )

    if hasattr(ctx.repo.conn, "pool"):
        next_num = await ctx.repo.conn.pool.fetchval("SELECT nextval('case_number')")
    else:
        cnt_row = await (await ctx.repo.conn.execute("SELECT COUNT(*) AS c FROM cases")).fetchone()
        next_num = int(cnt_row["c"]) + 101
    case_ref = f"CASE-{next_num:04d}"
    case_id = f"case-{str(ULID()).lower()}"
    raw_passage_token = generate_token(24)
    now = utc_now_iso()

    await ctx.repo.conn.execute(
        """
        INSERT INTO cases (
            id, workspace_id, role_id, ref, candidate_name, candidate_email,
            stage, passage_token_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'invited', ?, ?)
        """,
        (
            case_id,
            ctx.workspace.id,
            role_id,
            case_ref,
            body.candidate_name.strip(),
            body.candidate_email.strip().lower(),
            hash_token(raw_passage_token),
            now,
        ),
    )

    doc_text = f"invite:{ctx.workspace.name}:{role_row['title']}:{case_ref}:{now}"
    seal_id, seal_code = await issue_workspace_seal(
        ctx.repo.conn,
        request.app.state.settings,
        workspace_id=ctx.workspace.id,
        seal_type="invite",
        case_ref=case_ref,
        case_id=case_id,
        candidate_name=body.candidate_name.strip(),
        document_text=doc_text,
    )

    invite_url = f"/p/{raw_passage_token}"
    email_sender = request.app.state.email_sender
    await email_sender.send(
        to_email=body.candidate_email.strip().lower(),
        subject=f"Invitation from {ctx.workspace.name}: {role_row['title']}",
        body_text=(
            f"You were invited for {role_row['title']}. Verify Seal Code {seal_code} at /seal "
            f"and review what is recorded before consenting."
        ),
        link_url=invite_url,
    )
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=case_id,
        actor=ctx.user.email,
        action="candidate_invited",
        target=case_ref,
        detail={"seal_code": seal_code, "role_id": role_id},
    )

    return {
        "case": {
            "id": case_id,
            "ref": case_ref,
            "candidate_name": body.candidate_name.strip(),
            "candidate_email": body.candidate_email.strip().lower(),
            "candidate_initials": initials_from_name(body.candidate_name),
            "role_id": role_id,
            "role_title": role_row["title"],
            "stage": "invited",
            "created_at": now,
        },
        "seal_id": seal_id,
        "seal_code": seal_code,
        "passage_token": raw_passage_token,
        "invite_url": invite_url,
    }


@router.post("/workspace/domain/verify")
async def verify_workspace_domain(
    request: Request,
    body: DomainVerifyRequest,
    ctx: StudioContext = Depends(require_role("owner")),
):
    ws = ctx.workspace
    token = ws.verify_token or f"aphrodite-verify-{str(ULID()).lower()[:12]}"
    now = utc_now_iso()
    email_sender = request.app.state.email_sender

    # Support dev DNS simulation or email confirmation cleanly
    if body.simulate_confirm and not request.app.state.settings.smtp_host.strip():
        await ctx.repo.conn.execute(
            """
            UPDATE workspaces
            SET domain_status = 'verified', verify_token = ?, verified_at = ?
            WHERE id = ?
            """,
            (token, now, ws.id),
        )
        await ctx.repo.write_audit(
            workspace_id=ws.id,
            case_id=None,
            actor=ctx.user.email,
            action="domain_verified",
            target=ws.domain,
            detail={"method": body.method},
        )
    else:
        await ctx.repo.conn.execute(
            "UPDATE workspaces SET domain_status = 'pending', verify_token = ? WHERE id = ?",
            (token, ws.id),
        )
        await ctx.repo.conn.commit()
        if body.method == "email":
            await email_sender.send(
                to_email=ctx.user.email,
                subject=f"Verify domain {ws.domain} for {ws.name}",
                body_text=f"Confirm domain ownership using token {token}.",
                link_url=f"/studio/settings?verify_domain={token}",
            )

    updated = await ctx.repo.get_workspace(ws.id)
    assert updated is not None
    return updated


@router.post("/workspace/key/rotate")
async def rotate_workspace_signing_key(
    request: Request,
    ctx: StudioContext = Depends(require_role("owner")),
):
    settings = request.app.state.settings
    pub_pem, priv_enc = generate_ed25519_keypair(
        settings.signing_master_key, settings.studio_dir
    )
    await ctx.repo.conn.execute(
        "UPDATE workspaces SET signing_pubkey = ?, signing_privkey_enc = ? WHERE id = ?",
        (pub_pem, priv_enc, ctx.workspace.id),
    )
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=None,
        actor=ctx.user.email,
        action="signing_key_rotated",
        target=ctx.workspace.id,
    )
    updated = await ctx.repo.get_workspace(ctx.workspace.id)
    return updated
