import logging
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import av
import cv2
from PIL import Image

from app.detectors.audio_detection import resolve_ffmpeg
from app.detectors.faces import extract_primary_face
from app.detectors.visual import full_frame_extraction, heatmap_note, score_visual
from app.registry import ModelRegistry
from app.schemas import FaceReport, FrameScore, RegionScore

logger = logging.getLogger(__name__)


@dataclass
class SampledFrame:
    index: int
    timestamp_s: float
    path: Path
    face_found: bool
    face_box: tuple[int, int, int, int] | None
    original: Image.Image | None = None

    @property
    def image(self) -> Image.Image:
        if self.original is not None:
            return self.original
        with Image.open(self.path) as img:
            return img.convert("RGB")


def extract_video_audio(video_path: Path, out_wav: Path) -> Path | None:
    try:
        with av.open(str(video_path)) as container:
            if not container.streams.audio:
                return None
    except Exception:
        return None

    ffmpeg_bin = resolve_ffmpeg()
    proc = subprocess.run(
        [
            ffmpeg_bin,
            "-y",
            "-i",
            str(video_path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "wav",
            str(out_wav),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0 or not out_wav.exists() or out_wav.stat().st_size < 64:
        return None
    return out_wav


def sample_video_frames(
    video_path: Path,
    frames_dir: Path,
    max_frames: int = 32,
    landmarker: Any | None = None,
    *,
    disk_backed: bool = False,
) -> list[SampledFrame]:
    frames_dir.mkdir(parents=True, exist_ok=True)
    # Limit FFmpeg decoder buffers on small instances.
    if disk_backed and hasattr(cv2, "CAP_PROP_N_THREADS"):
        cap = cv2.VideoCapture(str(video_path), cv2.CAP_FFMPEG, [cv2.CAP_PROP_N_THREADS, 1])
    else:
        cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened() and disk_backed:
        cap.release()
        cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video file: {video_path}")

    try:
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0)
        if fps <= 0:
            fps = 25.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        duration_s = total_frames / fps if total_frames > 0 else 0.0

        # Sample up to 1 fps capped at max_frames
        target_count = min(max_frames, max(1, int(round(duration_s)) or 1))
        if total_frames > 0:
            step = max(1, total_frames // target_count)
            indices = [i * step for i in range(target_count) if i * step < total_frames]
        else:
            indices = list(range(0, max_frames * int(fps), max(1, int(fps))))[:max_frames]

        sampled: list[SampledFrame] = []
        for out_idx, frame_pos in enumerate(indices):
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_pos)
            ok, bgr = cap.read()
            if not ok or bgr is None:
                continue
            if disk_backed and max(bgr.shape[:2]) > 960:
                height, width = bgr.shape[:2]
                scale = 960 / max(width, height)
                size = (max(1, round(width * scale)), max(1, round(height * scale)))
                bgr = cv2.resize(bgr, size, interpolation=cv2.INTER_AREA)
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            pil_img = Image.fromarray(rgb)

            frame_path = frames_dir / f"frame_{out_idx:03d}.jpg"
            pil_img.save(frame_path, format="JPEG", quality=88)

            thumb = pil_img.copy()
            thumb.thumbnail((240, 240), Image.Resampling.LANCZOS)
            thumb.save(frames_dir / f"thumb_{out_idx:03d}.webp", format="WEBP", quality=82)

            extraction = extract_primary_face(pil_img, landmarker=landmarker)
            sampled.append(
                SampledFrame(
                    index=out_idx,
                    timestamp_s=round(frame_pos / fps, 2),
                    path=frame_path,
                    face_found=extraction.face_found,
                    face_box=extraction.face_box,
                    original=None if disk_backed else pil_img,
                )
            )
        return sampled
    finally:
        cap.release()


def analyze_video_frames(
    sampled: list[SampledFrame],
    scan_dir: Path,
    registry: ModelRegistry,
    synthetic_threshold: float = 0.9,
) -> FaceReport:
    if not sampled:
        return FaceReport(status="unavailable", score=None)

    visual = score_visual([sf.path for sf in sampled], registry, synthetic_threshold)
    scores = visual.frame_scores

    frame_entries: list[FrameScore] = []
    for sf, sc in zip(sampled, scores, strict=True):
        frame_entries.append(
            FrameScore(
                index=sf.index,
                t=sf.timestamp_s,
                score=round(float(sc), 4) if visual.detectors else None,
                face_found=sf.face_found,
            )
        )

    peak_pos = max(range(len(scores)), key=scores.__getitem__)
    peak_sf, peak_entry = sampled[peak_pos], frame_entries[peak_pos]
    agg_score = round(visual.score, 4) if visual.score is not None else None

    # Save top-level thumbnail from peak frame
    thumb_copy = peak_sf.image.copy()
    thumb_copy.thumbnail((480, 480), Image.Resampling.LANCZOS)
    thumb_copy.save(scan_dir / "thumb.webp", format="WEBP", quality=86)

    if not visual.detectors:
        return FaceReport(
            status="unavailable", frames=frame_entries,
            heatmap_note="Visual detectors are not installed on this server.",
        )
    note = heatmap_note(visual)
    regions: list[RegionScore] = []
    if registry.image_model is not None and note is None:
        try:
            from app.forensics.gradcam import generate_gradcam_artifacts

            # Explain the frame the deepfake examiner itself scored highest
            cam_pos = max(
                range(len(sampled)), key=lambda i: visual.deepfake_frame_scores[i]
            )
            peak_sf, peak_entry = sampled[cam_pos], frame_entries[cam_pos]
            hm_path = scan_dir / "frames" / f"frame_{peak_entry.index:03d}_heatmap.png"
            image = peak_sf.image
            extraction = extract_primary_face(image, landmarker=registry.face_landmarker)
            regions = generate_gradcam_artifacts(
                image,
                full_frame_extraction(image, extraction),
                registry.image_model,
                registry.device,
                hm_path,
            )
            if hm_path.exists():
                (scan_dir / "heatmap.png").write_bytes(hm_path.read_bytes())
        except Exception as exc:
            logger.warning("Peak frame Grad-CAM failed: %s", exc)

    any_face = any(f.face_found for f in frame_entries)
    return FaceReport(
        status="ok" if any_face else "no_face",
        score=agg_score,
        frames=frame_entries,
        peak_frame=peak_entry.index,
        face_box=list(peak_sf.face_box) if peak_sf.face_box else None,
        regions=regions,
        detectors=visual.detectors,
        heatmap_note=note,
    )


def ensure_frame_heatmap_cached(
    scan_dir: Path, frame_index: int, registry: ModelRegistry
) -> Path | None:
    frames_dir = scan_dir / "frames"
    hm_path = frames_dir / f"frame_{frame_index:03d}_heatmap.png"
    if hm_path.exists():
        return hm_path

    frame_jpg = frames_dir / f"frame_{frame_index:03d}.jpg"
    if not frame_jpg.exists() or registry.image_model is None:
        return None

    from app.detectors.image_detection import score_image_batch
    from app.forensics.gradcam import generate_gradcam_artifacts

    with Image.open(frame_jpg) as img:
        if score_image_batch(registry.image_model, [img], registry.device)[0] < 0.5:
            return None
        extraction = extract_primary_face(img, landmarker=registry.face_landmarker)
        generate_gradcam_artifacts(
            img,
            full_frame_extraction(img, extraction),
            registry.image_model,
            registry.device,
            hm_path,
        )
    return hm_path if hm_path.exists() else None
