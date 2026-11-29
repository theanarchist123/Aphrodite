"""Second visual examiner: detects fully AI-generated imagery (modern generators).

The EfficientNet deepfake model learned from GAN faces and scores modern AI portraits near
zero. This detector covers that gap. Each model has its own blind spot, so an image is
flagged when either one fires.
"""

from pathlib import Path
from typing import Any

import torch
from PIL import Image, ImageOps


def load_synthetic_model(model_dir: Path, device: torch.device) -> tuple[Any, Any]:
    from transformers import AutoImageProcessor, AutoModelForImageClassification

    processor = AutoImageProcessor.from_pretrained(str(model_dir), local_files_only=True)
    model = AutoModelForImageClassification.from_pretrained(
        str(model_dir), local_files_only=True, use_safetensors=True
    )
    model.to(device)
    model.eval()
    return processor, model


def score_synthetic_batch(
    model: Any,
    processor: Any,
    images: list[Image.Image],
    device: torch.device,
    batch_size: int = 4,
) -> list[float]:
    """Raw probability of the 'artificial' class for each image."""
    labels = {str(name).lower(): int(idx) for idx, name in model.config.id2label.items()}
    fake_index = labels["artificial"]
    scores: list[float] = []
    for start in range(0, len(images), batch_size):
        batch = [
            ImageOps.exif_transpose(im).convert("RGB")
            for im in images[start : start + batch_size]
        ]
        inputs = processor(images=batch, return_tensors="pt").to(device)
        with torch.no_grad():
            probs = model(**inputs).logits.softmax(dim=-1)
        scores.extend(float(p) for p in probs[:, fake_index].cpu().tolist())
    return scores


def calibrate(raw: float, threshold: float) -> float:
    """Map a raw score so that `threshold` lands on 0.5, the shared decision line."""
    if raw < threshold:
        # Never let rounding push an unflagged score onto the decision line
        return min(0.5 * raw / threshold, 0.4999)
    return min(1.0, 0.5 + 0.5 * (raw - threshold) / (1.0 - threshold))
