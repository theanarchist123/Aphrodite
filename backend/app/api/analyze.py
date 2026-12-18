import shutil

from fastapi import APIRouter, File, Request, UploadFile
from sse_starlette.sse import EventSourceResponse
from ulid import ULID

from app.db.repository import utc_now_iso
from app.errors import AppError
from app.pipeline.media_io import ingest_bytes
from app.pipeline.orchestrator import ScanJob
from app.pipeline.url_ingest import download_remote_media
from app.schemas import ScanCreateResponse, ScanReport, StageEvent, UrlAnalyzeRequest

router = APIRouter(prefix="/analyze", tags=["analyze"])


@router.post("", status_code=202, response_model=ScanCreateResponse)
async def create_scan(
    request: Request,
    file: UploadFile | None = File(default=None),
):
    settings = request.app.state.settings
    repo = request.app.state.repo
    worker = request.app.state.worker

    source_url: str | None = None
    filename = "upload"
    data: bytes

    content_type = (request.headers.get("content-type") or "").lower()
    if "application/json" in content_type:
        raw_json = await request.json()
        req = UrlAnalyzeRequest.model_validate(raw_json)
        source_url = req.url.strip()
        data, filename = await download_remote_media(source_url, settings)
    elif file is not None:
        filename = file.filename or "upload"
        data = await file.read()
    else:
        raise AppError(
            code="missing_input",
            message="No file or URL was provided.",
            hint="Upload a file or send JSON {\"url\": \"https://...\"}.",
            status_code=400,
        )

    if not data:
        raise AppError(
            code="empty_file",
            message="Uploaded media is empty.",
            hint="Choose a non-empty media file or link.",
            status_code=400,
        )

    scan_id = str(ULID())
    case_number = await repo.next_case_number()
    created_at = utc_now_iso()

    prepared = ingest_bytes(
        scan_id=scan_id,
        data=data,
        filename=filename,
        settings=settings,
        source_url=source_url,
    )

    await repo.create_scan(
        scan_id=scan_id,
        case_number=case_number,
        created_at=created_at,
        media=prepared.info,
    )

    worker.enqueue(
        ScanJob(
            scan_id=scan_id,
            case_number=case_number,
            created_at=created_at,
            media=prepared.info,
            scan_dir=prepared.scan_dir,
            original_path=prepared.original_path,
        )
    )

    return ScanCreateResponse(
        scan_id=scan_id,
        case_number=case_number,
        status="queued",
    )


@router.get("/{scan_id}")
async def get_scan(request: Request, scan_id: str):
    repo = request.app.state.repo
    result = await repo.get_scan(scan_id)
    if result is None:
        raise AppError(
            code="scan_not_found",
            message="This scan case could not be found.",
            hint="Check the scan ID or browse recent cases in History.",
            status_code=404,
        )
    return result


@router.get("/{scan_id}/events")
async def stream_scan_events(request: Request, scan_id: str):
    repo = request.app.state.repo
    events = request.app.state.events

    existing = await repo.get_scan(scan_id)
    if existing is None:
        raise AppError(
            code="scan_not_found",
            message="This scan case could not be found.",
            hint="Start a new scan from Analyze.",
            status_code=404,
        )

    async def event_generator():
        if isinstance(existing, ScanReport):
            event = StageEvent(
                scan_id=scan_id,
                status="complete",
                stage="complete",
                message=f"Complete. Case {existing.case_number} is ready.",
                progress=100,
            )
            yield {"event": event.stage, "data": event.model_dump_json()}
            return

        if existing.status == "failed":
            event = StageEvent(
                scan_id=scan_id,
                status="failed",
                stage="failed",
                message=f"Scan failed: {existing.error or 'Processing failed.'}",
                progress=100,
            )
            yield {"event": event.stage, "data": event.model_dump_json()}
            return

        async for ev in events.subscribe(scan_id):
            if await request.is_disconnected():
                break
            yield {
                "event": ev.stage,
                "data": ev.model_dump_json(),
            }

    return EventSourceResponse(event_generator())


@router.delete("/{scan_id}")
async def delete_scan(request: Request, scan_id: str):
    settings = request.app.state.settings
    repo = request.app.state.repo

    deleted = await repo.delete_scan(scan_id)
    if not deleted:
        raise AppError(
            code="scan_not_found",
            message="This scan case could not be found.",
            hint="It may already have been deleted.",
            status_code=404,
        )

    scan_dir = settings.scans_dir / scan_id
    if scan_dir.exists():
        shutil.rmtree(scan_dir, ignore_errors=True)

    return {"deleted": True, "scan_id": scan_id}
