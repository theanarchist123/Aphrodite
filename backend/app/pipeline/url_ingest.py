import ipaddress
import socket
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx

from app.errors import AppError
from app.pipeline.media_io import ALLOWED_MIMES, detect_mime_from_bytes
from app.schemas import MediaType
from app.settings import Settings

MAX_REDIRECTS = 3


def _is_forbidden_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return True
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
        or not ip.is_global
    )


def validate_public_url(url: str) -> tuple[str, str]:
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https"):
        raise AppError(
            code="url_blocked",
            message="Only http and https URLs are permitted.",
            hint="Paste a direct http:// or https:// media URL.",
            status_code=400,
        )
    hostname = parsed.hostname
    if not hostname:
        raise AppError(
            code="url_blocked",
            message="URL is missing a hostname.",
            hint="Enter a complete media link.",
            status_code=400,
        )
    if hostname.lower() in ("localhost", "ip6-localhost"):
        raise AppError(
            code="url_blocked",
            message="Local or private addresses cannot be fetched.",
            hint="Provide a publicly reachable media URL.",
            status_code=400,
        )

    # Reject literal forbidden IP immediately
    try:
        ip_literal = ipaddress.ip_address(hostname)
        if _is_forbidden_ip(str(ip_literal)):
            raise AppError(
                code="url_blocked",
                message="Private or loopback IP addresses are blocked.",
                hint="Provide a publicly reachable media URL.",
                status_code=400,
            )
        return url.strip(), hostname
    except ValueError:
        pass

    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(hostname, port)
    except socket.gaierror as exc:
        raise AppError(
            code="url_unreachable",
            message=f"Could not resolve host '{hostname}'.",
            hint="Check the domain spelling and try again.",
            status_code=400,
        ) from exc

    resolved_ips = [info[4][0] for info in infos if info[4]]
    if not resolved_ips or any(_is_forbidden_ip(ip) for ip in resolved_ips):
        raise AppError(
            code="url_blocked",
            message="Target resolves to a private, loopback, or link-local network.",
            hint="Provide a publicly reachable media URL.",
            status_code=400,
        )

    return url.strip(), hostname


def _media_type_from_content_type(ct: str, filename: str) -> MediaType | None:
    clean_ct = ct.split(";")[0].strip().lower()
    if clean_ct in ALLOWED_MIMES:
        return ALLOWED_MIMES[clean_ct][0]
    ext = Path(filename).suffix.lower()
    if ext in (".jpg", ".jpeg", ".png", ".webp"):
        return "image"
    if ext in (".wav", ".mp3", ".m4a", ".ogg"):
        return "audio"
    if ext in (".mp4", ".mov", ".webm"):
        return "video"
    return None


async def _request_with_safe_redirects(
    client: httpx.AsyncClient,
    method: str,
    url: str,
    headers: dict[str, str] | None = None,
) -> httpx.Response:
    current = url
    for _ in range(MAX_REDIRECTS + 1):
        current, _ = validate_public_url(current)
        resp = await client.request(method, current, headers=headers)
        if resp.is_redirect and "location" in resp.headers:
            current = urljoin(current, resp.headers["location"])
            continue
        return resp
    raise AppError(
        code="url_blocked",
        message="Too many redirects while fetching URL.",
        hint="Use the final direct link to the media file.",
        status_code=400,
    )


async def preview_remote_media(url: str, settings: Settings) -> dict[str, Any]:
    clean_url, domain = validate_public_url(url)
    filename = Path(urlparse(clean_url).path).name or "remote_media"

    async with httpx.AsyncClient(timeout=15.0, follow_redirects=False) as client:
        try:
            resp = await _request_with_safe_redirects(client, "HEAD", clean_url)
            if resp.status_code in (405, 501):
                resp = await _request_with_safe_redirects(
                    client, "GET", clean_url, headers={"Range": "bytes=0-4095"}
                )
        except httpx.HTTPError as exc:
            raise AppError(
                code="url_unreachable",
                message="Unable to connect to remote media URL.",
                hint=str(exc),
                status_code=400,
            ) from exc

    if resp.status_code >= 400:
        raise AppError(
            code="url_unreachable",
            message=f"Remote server returned HTTP {resp.status_code}.",
            hint="Verify that the link points directly to a public media file.",
            status_code=400,
        )

    ct = resp.headers.get("content-type", "")
    media_type = _media_type_from_content_type(ct, filename)
    if media_type is None:
        raise AppError(
            code="unsupported_type",
            message="The remote URL does not appear to be a supported image, audio, or video.",
            hint=(
                "Ensure the link resolves directly to JPG, PNG, WEBP, WAV, "
                "MP3, M4A, OGG, MP4, MOV, or WEBM."
            ),
            status_code=415,
        )

    raw_len = resp.headers.get("content-length")
    size_bytes = int(raw_len) if raw_len and raw_len.isdigit() else None
    max_mb = {
        "image": settings.max_image_mb,
        "audio": settings.max_audio_mb,
        "video": settings.max_video_mb,
    }[media_type]
    if size_bytes is not None and size_bytes > max_mb * 1024 * 1024:
        raise AppError(
            code="too_large",
            message=f"Remote {media_type} exceeds {max_mb} MB limit.",
            hint="Use a smaller media file.",
            status_code=413,
        )

    return {
        "url": str(resp.url),
        "domain": domain,
        "content_type": ct.split(";")[0].strip() or f"{media_type}/unknown",
        "media_type": media_type,
        "size_bytes": size_bytes,
        "filename": filename,
        "thumbnail": str(resp.url) if media_type == "image" else None,
    }


async def download_remote_media(url: str, settings: Settings) -> tuple[bytes, str]:
    clean_url, _ = validate_public_url(url)
    filename = Path(urlparse(clean_url).path).name or "remote_media"
    max_mb = max(settings.max_video_mb, settings.max_audio_mb, settings.max_image_mb)
    hard_cap_bytes = max_mb * 1024 * 1024

    current = clean_url
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=False) as client:
        for _ in range(MAX_REDIRECTS + 1):
            current, _ = validate_public_url(current)
            try:
                async with client.stream("GET", current) as resp:
                    if resp.is_redirect and "location" in resp.headers:
                        current = urljoin(current, resp.headers["location"])
                        continue
                    if resp.status_code >= 400:
                        raise AppError(
                            code="url_unreachable",
                            message=f"Remote server returned HTTP {resp.status_code}.",
                            hint="Check that the URL is still accessible.",
                            status_code=400,
                        )

                    chunks: list[bytes] = []
                    total = 0
                    async for chunk in resp.aiter_bytes(65536):
                        total += len(chunk)
                        if total > hard_cap_bytes:
                            raise AppError(
                                code="too_large",
                                message="Remote media exceeds maximum allowed upload size.",
                                hint="Provide a smaller clip or image.",
                                status_code=413,
                            )
                        chunks.append(chunk)

                    data = b"".join(chunks)
                    detect_mime_from_bytes(data, filename=filename)
                    return data, filename
            except AppError:
                raise
            except httpx.HTTPError as exc:
                raise AppError(
                    code="url_unreachable",
                    message="Failed while downloading remote media.",
                    hint=str(exc),
                    status_code=400,
                ) from exc

    raise AppError(
        code="url_blocked",
        message="Too many redirects while fetching URL.",
        hint="Use a direct media URL.",
        status_code=400,
    )
