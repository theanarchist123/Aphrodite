from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from fastapi import Depends, Request

from app.errors import AppError
from app.studio.repository import StudioRepository
from app.studio.schemas import UserOut, WorkspaceOut, WorkspaceRole


@dataclass
class StudioContext:
    user: UserOut
    workspace: WorkspaceOut
    role: WorkspaceRole
    repo: StudioRepository


def _extract_session_token(request: Request) -> str | None:
    settings = request.app.state.settings
    cookie_tok = request.cookies.get(settings.session_cookie_name)
    if cookie_tok:
        return cookie_tok.strip()
    auth_hdr = request.headers.get("authorization") or ""
    if auth_hdr.lower().startswith("bearer "):
        return auth_hdr[7:].strip()
    return None


async def get_studio_context(request: Request) -> StudioContext:
    token = _extract_session_token(request)
    if not token:
        raise AppError(
            code="unauthorized",
            message="Sign in to access Aphrodite Studio.",
            hint="Use your email magic link at /studio/signin.",
            status_code=401,
        )
    studio_repo: StudioRepository = request.app.state.studio_repo
    ctx = await studio_repo.get_session_context(token)
    if ctx is None:
        raise AppError(
            code="session_expired",
            message="Your session has expired or is invalid.",
            hint="Request a fresh sign-in link.",
            status_code=401,
        )
    user, workspace, role = ctx
    return StudioContext(user=user, workspace=workspace, role=role, repo=studio_repo)


def require_role(*allowed_roles: WorkspaceRole) -> Callable[..., StudioContext]:
    async def _dep(ctx: StudioContext = Depends(get_studio_context)) -> StudioContext:
        if ctx.role not in allowed_roles:
            raise AppError(
                code="forbidden",
                message="Your role does not allow this action.",
                hint=f"Requires one of: {', '.join(allowed_roles)}.",
                status_code=403,
            )
        return ctx

    return _dep
