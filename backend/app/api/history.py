from fastapi import APIRouter, Query, Request

router = APIRouter(prefix="/history", tags=["history"])


@router.get("")
async def list_history(
    request: Request,
    tier: str | None = Query(default=None),
    media: str | None = Query(default=None),
    q: str | None = Query(default=None),
    date_from: str | None = Query(default=None, alias="from"),
    date_to: str | None = Query(default=None, alias="to"),
    cursor: str | None = Query(default=None),
    limit: int = Query(default=24, ge=1, le=100),
):
    repo = request.app.state.repo
    items, next_cursor = await repo.list_history(
        tier=tier,
        media=media,
        q=q,
        date_from=date_from,
        date_to=date_to,
        cursor=cursor,
        limit=limit,
    )
    return {"items": items, "next_cursor": next_cursor}


@router.get("/stats")
async def history_stats(
    request: Request,
    days: int = Query(default=14, ge=1, le=90),
):
    repo = request.app.state.repo
    return await repo.get_stats(days=days)
