from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse

from app.db.storage import restore
from app.errors import AppError
from app.pipeline.video_pipeline import ensure_frame_heatmap_cached

router = APIRouter(tags=["media"])


def _find_first(scan_dir: Path, pattern: str) -> Path | None:
    matches = sorted(scan_dir.glob(pattern))
    return matches[0] if matches else None


@router.get("/media/{scan_id}/{kind:path}")
async def get_scan_media(request: Request, scan_id: str, kind: str):
    settings = request.app.state.settings
    registry = request.app.state.registry
    scan_dir = settings.scans_dir / scan_id
    conn = request.app.state.repo.conn
    if not scan_id.replace("-", "").replace("_", "").isalnum() or (
        not getattr(conn, "files", None) and not scan_dir.exists()
    ):
        raise AppError(
            code="scan_not_found",
            message="Media for this scan was not found.",
            hint="Verify the scan ID.",
            status_code=404,
        )

    async def original():
        if not getattr(conn, "files", None):
            return _find_first(scan_dir, "original.*")
        prefix = conn.files.relative(scan_dir) + "/original."
        row = await (
            await conn.execute(
                "SELECT path FROM media_objects WHERE starts_with(path,?) LIMIT 1", (prefix,)
            )
        ).fetchone()
        return scan_dir / Path(row["path"]).name if row else None

    target: Path | None = None
    if kind == "original":
        target = await original()
    elif kind == "thumb":
        target = scan_dir / "thumb.webp"
    elif kind == "heatmap":
        target = scan_dir / "heatmap.png"
    elif kind == "audio":
        target = scan_dir / "audio.wav"
        if await restore(conn, target):
            return FileResponse(path=target)
        target = await original()
    elif kind.startswith("frame/"):
        parts = kind.split("/")
        if len(parts) == 2 and parts[1].isdigit():
            target = scan_dir / "frames" / f"frame_{int(parts[1]):03d}.jpg"
        elif len(parts) == 3 and parts[1].isdigit() and parts[2] == "thumb":
            target = scan_dir / "frames" / f"thumb_{int(parts[1]):03d}.webp"
        elif len(parts) == 3 and parts[1].isdigit() and parts[2] == "heatmap":
            frame = scan_dir / "frames" / f"frame_{int(parts[1]):03d}.jpg"
            cached = frame.with_name(frame.stem + "_heatmap.png")
            if await restore(conn, cached):
                return FileResponse(path=cached)
            if await restore(conn, frame):
                target = ensure_frame_heatmap_cached(scan_dir, int(parts[1]), registry)
                if target and target.exists():
                    return FileResponse(path=target)
                target = None

    if target is None or not await restore(conn, target):
        raise AppError(
            code="media_not_found",
            message=f"Artifact '{kind}' is not available for this scan.",
            hint="Wait for the scan to finish or check that the media type produces this artifact.",
            status_code=404,
        )

    return FileResponse(path=target)


@router.get("/heatmap/{scan_id}")
async def get_heatmap_alias(request: Request, scan_id: str):
    return await get_scan_media(request, scan_id, "heatmap")
