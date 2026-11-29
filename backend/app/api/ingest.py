from fastapi import APIRouter, Request

from app.pipeline.url_ingest import preview_remote_media
from app.schemas import UrlAnalyzeRequest

router = APIRouter(prefix="/ingest", tags=["ingest"])


@router.post("/preview")
async def ingest_preview(request: Request, body: UrlAnalyzeRequest):
    settings = request.app.state.settings
    return await preview_remote_media(body.url, settings)
