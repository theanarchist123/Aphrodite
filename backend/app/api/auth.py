from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response

from app.errors import AppError
from app.studio.auth import StudioContext, get_studio_context, require_role
from app.studio.schemas import (
    AuthMeResponse,
    DevEmailOut,
    MagicLinkRequest,
    MagicLinkResponse,
    MemberAddRequest,
    MemberRolePatchRequest,
    MembershipOut,
    TodayResponse,
    VerifyTokenRequest,
    WorkspaceOut,
    WorkspacePatchRequest,
)
from app.studio.security import generate_token

router = APIRouter(tags=["studio-auth"])


@router.post("/auth/magic-link", response_model=MagicLinkResponse)
async def request_magic_link(request: Request, body: MagicLinkRequest):
    settings = request.app.state.settings
    if settings.cloud_storage and (
        not settings.smtp_host.strip() or not settings.studio_public_url.startswith("https://")
    ):
        raise AppError(
            code="email_unconfigured",
            message="Sign-in email is not configured.",
            hint="Configure SMTP and STUDIO_PUBLIC_URL on the backend.",
            status_code=503,
        )
    email = body.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise AppError(
            code="invalid_email",
            message="Enter a valid work email address.",
            hint="For example: priya@northwind.dev",
            status_code=400,
        )

    studio_repo = request.app.state.studio_repo
    email_sender = request.app.state.email_sender

    # Ensure user & workspace exist when optional onboarding fields arrive
    if body.name or body.workspace_name:
        await studio_repo.ensure_default_workspace_for_user(
            email=email, name=body.name, workspace_name=body.workspace_name
        )

    raw_token = generate_token(24)
    await studio_repo.create_magic_link(email, raw_token)
    verify_url = f"/studio/signin?token={raw_token}"

    await email_sender.send(
        to_email=email,
        subject="Sign in to Aphrodite Studio",
        body_text=(
            "Click or paste this one-time sign-in link (valid for 30 minutes). "
            "Never forward this link."
        ),
        link_url=verify_url,
    )

    is_dev = not request.app.state.settings.smtp_host.strip()
    return MagicLinkResponse(
        sent=True,
        dev_token=raw_token if is_dev else None,
        dev_verify_url=verify_url if is_dev else None,
    )


@router.post("/auth/verify", response_model=AuthMeResponse)
async def verify_magic_link(request: Request, response: Response, body: VerifyTokenRequest):
    studio_repo = request.app.state.studio_repo
    settings = request.app.state.settings

    email = await studio_repo.consume_magic_link(body.token)
    if not email:
        raise AppError(
            code="invalid_token",
            message="This sign-in link is invalid or has expired.",
            hint="Request a new magic link at /studio/signin.",
            status_code=401,
        )

    user, workspace, role = await studio_repo.ensure_default_workspace_for_user(email=email)
    session_token = generate_token(32)
    await studio_repo.create_session(
        user_id=user.id,
        workspace_id=workspace.id,
        raw_token=session_token,
        ttl_hours=settings.session_ttl_hours,
    )
    await studio_repo.write_audit(
        workspace_id=workspace.id,
        case_id=None,
        actor=user.email,
        action="user_signed_in",
        target=workspace.id,
    )

    response.set_cookie(
        key=settings.session_cookie_name,
        value=session_token,
        httponly=True,
        samesite="lax",
        max_age=settings.session_ttl_hours * 3600,
        path="/",
    )
    return AuthMeResponse(
        user=user, workspace=workspace, role=role, storage=settings.storage_status
    )


@router.post("/auth/signout")
async def sign_out(request: Request, response: Response):
    settings = request.app.state.settings
    studio_repo = request.app.state.studio_repo
    tok = request.cookies.get(settings.session_cookie_name)
    if tok:
        await studio_repo.delete_session(tok)
    response.delete_cookie(key=settings.session_cookie_name, path="/")
    return {"signed_out": True}


@router.get("/me", response_model=AuthMeResponse)
async def get_me(ctx: StudioContext = Depends(get_studio_context)):
    return AuthMeResponse(
        user=ctx.user,
        workspace=ctx.workspace,
        role=ctx.role,
        storage=ctx.repo.settings.storage_status,
    )


@router.get("/dev/inbox", response_model=list[DevEmailOut])
async def get_dev_inbox(request: Request):
    if request.app.state.settings.cloud_storage:
        return []
    return await request.app.state.studio_repo.list_dev_emails()


@router.get("/studio/today", response_model=TodayResponse)
async def get_studio_today(
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    return await ctx.repo.get_today_summary(ctx.workspace.id)


@router.get("/workspace", response_model=WorkspaceOut)
async def get_workspace(
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "interviewer", "manager")),
):
    return ctx.workspace


@router.patch("/workspace", response_model=WorkspaceOut)
async def update_workspace(
    body: WorkspacePatchRequest,
    ctx: StudioContext = Depends(require_role("owner")),
):
    updated = await ctx.repo.patch_workspace(
        workspace_id=ctx.workspace.id,
        name=body.name,
        domain=body.domain,
        charter=body.charter,
    )
    assert updated is not None
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=None,
        actor=ctx.user.email,
        action="workspace_updated",
        target=ctx.workspace.id,
    )
    return updated


@router.get("/workspace/members", response_model=list[MembershipOut])
async def list_workspace_members(
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    return await ctx.repo.list_members(ctx.workspace.id)


@router.post("/workspace/members", response_model=MembershipOut)
async def add_workspace_member(
    body: MemberAddRequest,
    ctx: StudioContext = Depends(require_role("owner")),
):
    member = await ctx.repo.add_or_update_member(
        workspace_id=ctx.workspace.id,
        email=body.email,
        name=body.name,
        role=body.role,
    )
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=None,
        actor=ctx.user.email,
        action="member_added",
        target=member.email,
        detail={"role": member.role},
    )
    return member


@router.patch("/workspace/members/{user_id}", response_model=MembershipOut)
async def patch_workspace_member(
    user_id: str,
    body: MemberRolePatchRequest,
    ctx: StudioContext = Depends(require_role("owner")),
):
    updated = await ctx.repo.patch_member_role(
        workspace_id=ctx.workspace.id,
        user_id=user_id,
        role=body.role,
    )
    if updated is None:
        raise AppError(
            code="member_not_found",
            message="Workspace member not found.",
            hint="Check the team roster under Settings.",
            status_code=404,
        )
    await ctx.repo.write_audit(
        workspace_id=ctx.workspace.id,
        case_id=None,
        actor=ctx.user.email,
        action="member_role_updated",
        target=updated.email,
        detail={"role": body.role},
    )
    return updated


@router.get("/workspace/audit")
async def get_workspace_audit(
    case_id: str | None = None,
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    events = await ctx.repo.list_audit(workspace_id=ctx.workspace.id, case_id=case_id)
    return {"items": [e.model_dump() for e in events]}
