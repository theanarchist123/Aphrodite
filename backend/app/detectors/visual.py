"""Combines the two visual examiners into one visual signal.

Both score the full frame. On labelled samples, cropping to the face made the EfficientNet
model miss fakes (17/20 correct when cropped, 20/20 on the full frame).
"""

from collections.abc import Sequence
from contextlib import nullcontext
from dataclasses import dataclass, replace
from pathlib import Path

from PIL import Image, ImageOps

from app.detectors.audio_detection import top_third_mean
from app.detectors.faces import FaceExtraction
from app.detectors.synthetic_detector import calibrate, score_synthetic_batch
from app.registry import ModelRegistry
from app.schemas import DetectorScore

DEEPFAKE_THRESHOLD = 0.5
MAX_SYNTHETIC_FRAMES = 8  # the second examiner is slow on CPU, so video is sub-sampled


@dataclass
class VisualScores:
    score: float | None
    frame_scores: list[float]
    detectors: list[DetectorScore]
    deepfake_frame_scores: list[float]
    compact: bool = False

    def flagged(self, detector_id: str) -> bool:
        return any(d.id == detector_id and d.flagged for d in self.detectors)


def _evenly_spaced(total: int, limit: int) -> list[int]:
    if total <= limit:
        return list(range(total))
    return sorted({round(i * (total - 1) / (limit - 1)) for i in range(limit)})


def full_frame_extraction(image: Image.Image, extraction: FaceExtraction) -> FaceExtraction:
    """Grad-CAM must explain the same pixels the model scored: the whole frame."""
    fixed = ImageOps.exif_transpose(image).convert("RGB")
    return replace(extraction, crop_image=fixed, crop_box=(0, 0, fixed.width, fixed.height))


def score_image_batch(model, images, device):
    from app.detectors.image_detection import score_image_batch as score

    return score(model, images, device)


def _open_image(source: Image.Image | Path):
    return Image.open(source) if isinstance(source, Path) else nullcontext(source)


def score_visual(
    images: Sequence[Image.Image | Path],
    registry: ModelRegistry,
    synthetic_threshold: float,
) -> VisualScores:
    detectors: list[DetectorScore] = []
    frame_scores = [0.0] * len(images)
    deepfake_scores: list[float] = []
    aggregates: list[float] = []

    compact = getattr(registry, "compact", None)
    if images and compact is not None:
        deepfake_scores = compact.frames(images)
    elif images and registry.image_model is not None:
        # Open only the current video frame. Keep aggregation across the entire clip.
        for source in images:
            with _open_image(source) as img:
                deepfake_scores.extend(
                    score_image_batch(registry.image_model, [img], registry.device)
                )
    if deepfake_scores:
        aggregate = top_third_mean(deepfake_scores)
        aggregates.append(aggregate)
        frame_scores = list(deepfake_scores)
        detectors.append(
            DetectorScore(
                id="detector-deepfake",
                name="Deepfake examiner (ViT)" if compact else "Deepfake examiner",
                looks_for="GAN-generated and doctored faces",
                raw_score=round(aggregate, 4),
                threshold=DEEPFAKE_THRESHOLD,
                flagged=aggregate >= DEEPFAKE_THRESHOLD,
            )
        )

    if images and registry.synthetic_model is not None:
        picks = _evenly_spaced(len(images), MAX_SYNTHETIC_FRAMES)
        raw: list[float] = []
        for i in picks:
            source = images[i]
            with _open_image(source) as img:
                raw.extend(
                    score_synthetic_batch(
                        registry.synthetic_model,
                        registry.synthetic_processor,
                        [img],
                        registry.device,
                    )
                )
        calibrated = [calibrate(r, synthetic_threshold) for r in raw]
        for i, value in zip(picks, calibrated, strict=True):
            frame_scores[i] = max(frame_scores[i], value)
        aggregate = top_third_mean(calibrated)
        aggregates.append(aggregate)
        detectors.append(
            DetectorScore(
                id="detector-genai",
                name="AI-image examiner",
                looks_for="Images made by modern AI generators",
                raw_score=round(top_third_mean(raw), 4),
                threshold=synthetic_threshold,
                flagged=aggregate >= 0.5,
            )
        )

    return VisualScores(
        score=max(aggregates) if aggregates else None,
        frame_scores=frame_scores,
        detectors=detectors,
        deepfake_frame_scores=deepfake_scores,
        compact=compact is not None,
    )


def heatmap_note(visual: VisualScores) -> str | None:
    """Why no heatmap is shown. Attention behind an unflagged result is not evidence."""
    if visual.compact:
        return "The compact video detector scores whole frames and has no Grad-CAM heatmap."
    if visual.flagged("detector-deepfake"):
        return None
    if visual.flagged("detector-genai"):
        return (
            "The AI-image examiner flagged this file. It judges the picture as a whole "
            "and does not produce a heatmap."
        )
    return "No heatmap, because the deepfake examiner did not flag this file."
