from fastapi import APIRouter, Request

from app.errors import AppError
from app.schemas import ActionToggleRequest

router = APIRouter(tags=["actions"])


@router.patch("/analyze/{scan_id}/actions/{index}")
async def update_action_state(
    request: Request,
    scan_id: str,
    index: int,
    body: ActionToggleRequest,
):
    repo = request.app.state.repo
    try:
        updated = await repo.toggle_action(scan_id, index, body.done)
    except IndexError as exc:
        raise AppError(
            code="action_not_found",
            message="That action item does not exist on this case.",
            hint="Reload the case report to see current actions.",
            status_code=404,
        ) from exc

    if not updated:
        raise AppError(
            code="scan_not_found",
            message="Case not found or still processing.",
            hint="Wait until the scan completes before updating checklist progress.",
            status_code=404,
        )
    return {"scan_id": scan_id, "index": index, "done": body.done}
