import asyncio
from pathlib import Path

from fastapi import APIRouter, File, Request, UploadFile
from fastapi.responses import FileResponse

from app.errors import AppError
from app.hiring.schemas import CompareResult
from app.hiring.service import compare_two_files

router = APIRouter(prefix="/hiring", tags=["hiring"])


@router.post("/compare", response_model=CompareResult)
async def compare_uploads(
    request: Request,
    file_a: UploadFile = File(...),
    file_b: UploadFile = File(...),
):
    settings = request.app.state.settings
    registry = request.app.state.registry
    data_a = await file_a.read()
    data_b = await file_b.read()
    if not data_a or not data_b:
        raise AppError(
            code="empty_file",
            message="Both files must be non-empty.",
            hint="Upload two images, audio recordings, or video clips.",
            status_code=400,
        )

    return await asyncio.to_thread(
        compare_two_files,
        data_a,
        file_a.filename or "stage_a",
        data_b,
        file_b.filename or "stage_b",
        registry,
        settings,
    )


@router.get("/compare/{compare_id}/{side}/{filename}")
async def get_compare_media(
    request: Request,
    compare_id: str,
    side: str,
    filename: str,
):
    if side not in ("a", "b"):
        raise AppError(
            code="media_not_found",
            message="Invalid comparison side.",
            hint="Must be 'a' or 'b'.",
            status_code=404,
        )
    settings = request.app.state.settings
    safe_name = Path(filename).name
    target = settings.hiring_dir / "compares" / compare_id / side / safe_name
    if not target.exists():
        raise AppError(
            code="media_not_found",
            message="Comparison artifact not found.",
            hint="Re-run the comparison.",
            status_code=404,
        )
    return FileResponse(target)
