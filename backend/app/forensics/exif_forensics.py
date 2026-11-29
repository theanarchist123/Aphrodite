from datetime import datetime
from pathlib import Path

import av
import exifread
from PIL import Image, ImageOps

from app.schemas import MetadataField, MetadataReport, ProvenanceEvent

EDITING_TOOLS = (
    "photoshop",
    "gimp",
    "remini",
    "faceapp",
    "snapseed",
    "lightroom",
    "midjourney",
    "stable diffusion",
    "dall-e",
    "ffmpeg",
    "lavf",
    "premiere",
    "capcut",
)


def _parse_exif_dt(raw: str) -> datetime | None:
    for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S"):
        try:
            return datetime.strptime(raw.strip()[:19], fmt)
        except ValueError:
            continue
    return None


def _matches_editor(val: str) -> bool:
    low = val.lower()
    return any(tool in low for tool in EDITING_TOOLS)


def _gps_to_decimal(coords_tag, ref_tag) -> float | None:
    try:
        vals = coords_tag.values
        d = float(vals[0].num) / float(vals[0].den or 1)
        m = float(vals[1].num) / float(vals[1].den or 1)
        s = float(vals[2].num) / float(vals[2].den or 1)
        dec = d + m / 60.0 + s / 3600.0
        if str(ref_tag).strip().upper() in ("S", "W"):
            dec = -dec
        return round(dec, 5)
    except Exception:
        return None


def analyze_image_metadata(
    image_path: Path, submitted_at: str
) -> tuple[MetadataReport, float]:
    fields: list[MetadataField] = []
    timeline: list[ProvenanceEvent] = []
    anomalies = 0
    weak_anomalies = 0

    with image_path.open("rb") as f:
        tags = exifread.process_file(f, details=False)

    with Image.open(image_path) as img:
        fixed = ImageOps.exif_transpose(img)
        main_ratio = fixed.width / max(1, fixed.height)
        png_info = dict(img.info) if hasattr(img, "info") else {}

    software = str(tags.get("Image Software") or png_info.get("Software") or "").strip()
    make = str(tags.get("Image Make") or "").strip()
    model = str(tags.get("Image Model") or "").strip()
    dt_orig = str(tags.get("EXIF DateTimeOriginal") or "").strip()
    dt_mod = str(tags.get("Image DateTime") or "").strip()
    lens = str(tags.get("EXIF LensModel") or "").strip()

    if software:
        edited = _matches_editor(software)
        status = "anomaly" if edited else "ok"
        reading = (
            f"Processed with {software}"
            if edited
            else f"Software tag present ({software})"
        )
        if edited:
            anomalies += 1
        fields.append(
            MetadataField(
                id="meta-software",
                key="Software",
                value=software,
                status=status,
                reading=reading,
            )
        )
        timeline.append(
            ProvenanceEvent(
                label=f"Processed by {software}",
                at=dt_mod or None,
                detail=reading,
                gap_before=not bool(dt_orig),
            )
        )
    else:
        fields.append(
            MetadataField(
                id="meta-software",
                key="Software",
                value="not present",
                status="ok",
                reading="No editor signature recorded",
            )
        )

    if make or model:
        cam_val = f"{make} {model}".strip()
        fields.append(
            MetadataField(
                id="meta-camera",
                key="Camera",
                value=cam_val,
                status="ok",
                reading="Device EXIF preserved" + (f" · Lens: {lens}" if lens else ""),
            )
        )
    else:
        weak_anomalies += 1
        fields.append(
            MetadataField(
                id="meta-camera",
                key="Camera model",
                value="not present",
                status="note",
                reading="Common for social messaging or synthetic images",
            )
        )

    if dt_orig:
        fields.append(
            MetadataField(
                id="meta-created",
                key="Captured",
                value=dt_orig,
                status="ok",
                reading="Original shutter timestamp present",
            )
        )
        timeline.insert(
            0,
            ProvenanceEvent(
                label="Captured",
                at=dt_orig,
                detail=f"{make} {model}".strip() or "Camera EXIF",
                gap_before=False,
            ),
        )
        if dt_mod:
            parsed_o = _parse_exif_dt(dt_orig)
            parsed_m = _parse_exif_dt(dt_mod)
            if parsed_o and parsed_m:
                diff = (parsed_m - parsed_o).total_seconds()
                if diff < -60 or diff > 86400:
                    anomalies += 1
                    fields.append(
                        MetadataField(
                            id="meta-modified",
                            key="Modified",
                            value=dt_mod,
                            status="anomaly",
                            reading="Modification time diverges from capture time",
                        )
                    )
    else:
        weak_anomalies += 1
        fields.append(
            MetadataField(
                id="meta-created",
                key="Captured",
                value="not present",
                status="note",
                reading="Capture timestamp stripped or absent",
            )
        )

    lat = _gps_to_decimal(tags.get("GPS GPSLatitude"), tags.get("GPS GPSLatitudeRef"))
    lon = _gps_to_decimal(tags.get("GPS GPSLongitude"), tags.get("GPS GPSLongitudeRef"))
    if lat is not None and lon is not None:
        fields.append(
            MetadataField(
                id="meta-gps",
                key="GPS location",
                value=f"{lat}, {lon}",
                status="note",
                reading="Coordinates embedded (privacy note, not an anomaly)",
            )
        )
    else:
        fields.append(
            MetadataField(
                id="meta-gps",
                key="GPS location",
                value="not present",
                status="ok",
                reading="No coordinates embedded",
            )
        )

    # Check embedded EXIF thumbnail ratio mismatch if present
    with image_path.open("rb") as f2:
        full_tags = exifread.process_file(f2, details=True)
    if "JPEGThumbnail" in full_tags:
        try:
            import io

            thumb_bytes = full_tags["JPEGThumbnail"]
            with Image.open(io.BytesIO(thumb_bytes)) as th:
                t_ratio = th.width / max(1, th.height)
                if abs(t_ratio - main_ratio) > 0.12:
                    anomalies += 1
                    fields.append(
                        MetadataField(
                            id="meta-exif-thumb",
                            key="EXIF Thumbnail",
                            value=f"{th.width}×{th.height}",
                            status="anomaly",
                            reading="Embedded thumbnail aspect differs from main image",
                        )
                    )
        except Exception:
            pass

    # StableDiffusion / AI PNG chunk check
    for chunk_key in ("parameters", "prompt", "workflow"):
        if chunk_key in png_info:
            anomalies += 1
            fields.append(
                MetadataField(
                    id="meta-ai-chunk",
                    key="AI Generation Chunk",
                    value=chunk_key,
                    status="anomaly",
                    reading="Synthetic generation prompt metadata found in PNG",
                )
            )
            break

    timeline.append(
        ProvenanceEvent(
            label="Submitted to Aphrodite",
            at=submitted_at,
            detail=image_path.name,
            gap_before=bool(not dt_orig and not software),
        )
    )

    meta_score = min(1.0, anomalies * 0.38 + weak_anomalies * 0.12)
    return (
        MetadataReport(
            status="ok",
            fields=fields,
            timeline=timeline,
            anomaly_count=anomalies,
        ),
        round(meta_score, 4),
    )


def analyze_av_metadata(
    media_path: Path, submitted_at: str
) -> tuple[MetadataReport, float]:
    fields: list[MetadataField] = []
    timeline: list[ProvenanceEvent] = []
    anomalies = 0
    weak_anomalies = 0

    try:
        with av.open(str(media_path)) as container:
            tags = {k.lower(): str(v) for k, v in (container.metadata or {}).items()}
            for stream in container.streams:
                for k, v in (stream.metadata or {}).items():
                    tags.setdefault(k.lower(), str(v))
    except Exception:
        return (
            MetadataReport(
                status="ok",
                fields=[
                    MetadataField(
                        id="meta-container",
                        key="Container",
                        value=media_path.suffix,
                        status="note",
                        reading="Stream metadata unavailable",
                    )
                ],
                timeline=[
                    ProvenanceEvent(
                        label="Submitted to Aphrodite",
                        at=submitted_at,
                        detail=media_path.name,
                        gap_before=True,
                    )
                ],
                anomaly_count=0,
            ),
            0.15,
        )

    encoder = tags.get("encoder") or tags.get("writing_application") or ""
    creation_time = tags.get("creation_time") or ""
    make_tag = tags.get("com.apple.quicktime.make") or tags.get("make") or ""
    model_tag = tags.get("com.apple.quicktime.model") or tags.get("model") or ""

    if encoder:
        reencoded = _matches_editor(encoder)
        if reencoded:
            anomalies += 1
        fields.append(
            MetadataField(
                id="meta-encoder",
                key="Encoder",
                value=encoder,
                status="anomaly" if reencoded else "ok",
                reading=(
                    "Re-encoded after capture"
                    if reencoded
                    else "Container encoder tag present"
                ),
            )
        )
        timeline.append(
            ProvenanceEvent(
                label="Re-encoded",
                at=creation_time or None,
                detail=encoder,
                gap_before=not bool(creation_time),
            )
        )

    if creation_time:
        fields.append(
            MetadataField(
                id="meta-created",
                key="Created",
                value=creation_time,
                status="ok",
                reading="Container creation timestamp present",
            )
        )
        timeline.insert(
            0,
            ProvenanceEvent(
                label="Container created",
                at=creation_time,
                detail=f"{make_tag} {model_tag}".strip() or media_path.name,
                gap_before=False,
            ),
        )
    else:
        weak_anomalies += 1
        fields.append(
            MetadataField(
                id="meta-created",
                key="Created",
                value="not present",
                status="note",
                reading="Capture timestamp removed",
            )
        )

    if make_tag or model_tag:
        fields.append(
            MetadataField(
                id="meta-device",
                key="Device",
                value=f"{make_tag} {model_tag}".strip(),
                status="ok",
                reading="Capture device tag present",
            )
        )

    if not fields:
        weak_anomalies += 1
        fields.append(
            MetadataField(
                id="meta-container",
                key="Container tags",
                value="stripped",
                status="note",
                reading="No container tags present",
            )
        )

    timeline.append(
        ProvenanceEvent(
            label="Submitted to Aphrodite",
            at=submitted_at,
            detail=media_path.name,
            gap_before=not bool(creation_time),
        )
    )

    meta_score = min(1.0, anomalies * 0.35 + weak_anomalies * 0.12)
    return (
        MetadataReport(
            status="ok",
            fields=fields,
            timeline=timeline,
            anomaly_count=anomalies,
        ),
        round(meta_score, 4),
    )
