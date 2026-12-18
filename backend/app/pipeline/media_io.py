import hashlib
import io
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

import av
import filetype
from PIL import Image, ImageOps

from app.errors import AppError
from app.schemas import MediaInfo, MediaType
from app.settings import Settings

ALLOWED_MIMES: dict[str, tuple[MediaType, str]] = {
    "image/jpeg": ("image", ".jpg"),
    "image/png": ("image", ".png"),
    "image/webp": ("image", ".webp"),
    "audio/wav": ("audio", ".wav"),
    "audio/x-wav": ("audio", ".wav"),
    "audio/mpeg": ("audio", ".mp3"),
    "audio/mp3": ("audio", ".mp3"),
    "audio/mp4": ("audio", ".m4a"),
    "audio/x-m4a": ("audio", ".m4a"),
    "audio/ogg": ("audio", ".ogg"),
    "video/mp4": ("video", ".mp4"),
    "video/quicktime": ("video", ".mov"),
    "video/webm": ("video", ".webm"),
}


@dataclass
class PreparedMedia:
    info: MediaInfo
    scan_dir: Path
    original_path: Path
    thumb_path: Path | None = None


def detect_mime_from_bytes(data: bytes, filename: str = "") -> tuple[MediaType, str, str]:
    kind = filetype.guess(data[:4096])
    mime = kind.mime if kind else None

    # Handle containers where filetype reports video/mp4 for .m4a or audio/ogg vs video/webm
    ext_lower = Path(filename).suffix.lower()
    if mime == "video/mp4" and ext_lower == ".m4a":
        mime = "audio/mp4"
    elif mime == "audio/x-wav":
        mime = "audio/wav"

    # WebM / Matroska check
    if mime == "video/x-matroska" and ext_lower == ".webm":
        mime = "video/webm"

    if not mime or mime not in ALLOWED_MIMES:
        raise AppError(
            code="unsupported_type",
            message="This file type is not supported.",
            hint=(
                "Upload a JPG, PNG, WEBP image, WAV, MP3, M4A, OGG audio, "
                "or MP4, MOV, WEBM video."
            ),
            status_code=415,
        )

    media_type, canonical_ext = ALLOWED_MIMES[mime]
    return media_type, mime, canonical_ext


def enforce_size_limit(media_type: MediaType, size_bytes: int, settings: Settings) -> None:
    limits_mb = {
        "image": settings.max_image_mb,
        "audio": settings.max_audio_mb,
        "video": settings.max_video_mb,
    }
    max_mb = limits_mb[media_type]
    if size_bytes > max_mb * 1024 * 1024:
        raise AppError(
            code="too_large",
            message=f"{media_type.capitalize()} exceeds the {max_mb} MB limit.",
            hint=f"Trim or compress the {media_type} below {max_mb} MB and try again.",
            status_code=413,
        )


def probe_media_dimensions(
    file_path: Path, media_type: MediaType
) -> tuple[float | None, int | None, int | None]:
    if media_type == "image":
        with Image.open(file_path) as img:
            fixed = ImageOps.exif_transpose(img)
            return None, fixed.width, fixed.height

    try:
        with av.open(str(file_path)) as container:
            duration_s = (
                round(container.duration / 1_000_000.0, 2) if container.duration else None
            )
            width = None
            height = None
            if container.streams.video:
                vs = container.streams.video[0]
                width = vs.width
                height = vs.height
            return duration_s, width, height
    except Exception:
        return None, None, None


def save_image_thumbnail(src_path: Path, dest_path: Path, max_dim: int = 480) -> Path:
    with Image.open(src_path) as img:
        fixed = ImageOps.exif_transpose(img).convert("RGB")
        fixed.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
        fixed.save(dest_path, format="WEBP", quality=86)
    return dest_path


def resolve_ffmpeg_bin() -> str:
    sys_bin = shutil.which("ffmpeg")
    if sys_bin:
        return sys_bin
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


def normalize_audio_wav(src_path: Path, out_wav: Path, sample_rate: int = 16000) -> Path:
    ffmpeg_bin = resolve_ffmpeg_bin()
    proc = subprocess.run(
        [
            ffmpeg_bin,
            "-y",
            "-i",
            str(src_path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(sample_rate),
            "-f",
            "wav",
            str(out_wav),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0 or not out_wav.exists():
        raise RuntimeError(f"Audio normalization failed: {proc.stderr[-300:]}")
    return out_wav


def ingest_bytes(
    scan_id: str,
    data: bytes,
    filename: str,
    settings: Settings,
    source_url: str | None = None,
) -> PreparedMedia:
    return ingest_stream(scan_id, io.BytesIO(data), filename, settings, source_url)


def ingest_stream(
    scan_id: str,
    stream: BinaryIO,
    filename: str,
    settings: Settings,
    source_url: str | None = None,
) -> PreparedMedia:
    # UploadFile is already spooled by Starlette. Validate before making a disk copy.
    size = stream.seek(0, io.SEEK_END)
    stream.seek(0)
    if not size:
        raise AppError(
            code="empty_file",
            message="Uploaded media is empty.",
            hint="Choose a non-empty media file or link.",
            status_code=400,
        )
    media_type, mime, canonical_ext = detect_mime_from_bytes(stream.read(4096), filename)
    enforce_size_limit(media_type, size, settings)
    stream.seek(0)
    digest = hashlib.sha256()
    scan_dir = settings.scans_dir / scan_id
    scan_dir.mkdir(parents=True, exist_ok=True)
    original_path = scan_dir / f"original{canonical_ext}"
    with original_path.open("wb") as output:
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
            output.write(chunk)

    duration_s, width, height = probe_media_dimensions(original_path, media_type)

    if media_type == "audio" and duration_s and duration_s > settings.max_audio_seconds:
        raise AppError(
            code="too_large",
            message=f"Audio exceeds {settings.max_audio_seconds}s maximum duration.",
            hint="Upload a shorter clip.",
            status_code=413,
        )
    if media_type == "video" and duration_s and duration_s > settings.max_video_seconds:
        raise AppError(
            code="too_large",
            message=f"Video exceeds {settings.max_video_seconds}s maximum duration.",
            hint="Upload a shorter video clip.",
            status_code=413,
        )

    thumb_path: Path | None = None
    if media_type == "image":
        thumb_path = save_image_thumbnail(original_path, scan_dir / "thumb.webp")

    info = MediaInfo(
        type=media_type,
        filename=Path(filename).name or f"upload{canonical_ext}",
        source_url=source_url,
        mime=mime,
        size_bytes=size,
        sha256=digest.hexdigest(),
        duration_s=duration_s,
        width=width,
        height=height,
    )
    return PreparedMedia(
        info=info,
        scan_dir=scan_dir,
        original_path=original_path,
        thumb_path=thumb_path,
    )
