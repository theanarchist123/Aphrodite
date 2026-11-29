from contextlib import contextmanager
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import torch
from PIL import Image, ImageOps
from pytorch_grad_cam import GradCAM

from app.detectors.faces import FaceExtraction
from app.detectors.image_detection import preprocess_pil_image
from app.schemas import RegionScore

# Aphrodite thermal color ramp:
# #2A1458 -> #7B2382 -> #C83E73 -> #F5774F -> #FDBA5C -> #FCF3B0
_THERMAL_STOPS: list[tuple[float, tuple[int, int, int]]] = [
    (0.00, (42, 20, 88)),
    (0.22, (123, 35, 130)),
    (0.42, (200, 62, 115)),
    (0.62, (245, 119, 79)),
    (0.82, (253, 186, 92)),
    (1.00, (252, 243, 176)),
]


def _build_thermal_lut() -> np.ndarray:
    lut = np.zeros((256, 3), dtype=np.uint8)
    for idx in range(256):
        t = idx / 255.0
        for s_i in range(1, len(_THERMAL_STOPS)):
            p0, c0 = _THERMAL_STOPS[s_i - 1]
            p1, c1 = _THERMAL_STOPS[s_i]
            if t <= p1:
                k = (t - p0) / max(1e-6, p1 - p0)
                lut[idx] = [
                    round(c0[0] + (c1[0] - c0[0]) * k),
                    round(c0[1] + (c1[1] - c0[1]) * k),
                    round(c0[2] + (c1[2] - c0[2]) * k),
                ]
                break
    return lut


_THERMAL_LUT = _build_thermal_lut()


class _FakeLogitTarget:
    def __call__(self, model_output: torch.Tensor) -> torch.Tensor:
        if model_output.ndim == 0:
            return model_output
        if model_output.ndim == 1:
            return model_output[0]
        return model_output[0, -1]


@contextmanager
def _enable_all_grads(model: torch.nn.Module):
    prev: list[tuple[torch.nn.Parameter, bool]] = []
    for p in model.parameters():
        prev.append((p, p.requires_grad))
        p.requires_grad_(True)
    try:
        yield
    finally:
        for p, state in prev:
            p.requires_grad_(state)


def render_thermal_rgba(cam_full: np.ndarray) -> Image.Image:
    norm = np.clip(cam_full, 0.0, 1.0)
    indices = np.clip((norm * 255).astype(np.uint8), 0, 255)
    rgb = _THERMAL_LUT[indices]
    # Keep zero/very low values transparent so original face shows through cleanly
    alpha = np.where(norm < 0.08, 0, np.clip(norm * 235.0, 0, 235)).astype(np.uint8)
    rgba = np.dstack([rgb, alpha])
    return Image.fromarray(rgba, mode="RGBA")


def compute_region_scores(
    cam_full: np.ndarray,
    extraction: FaceExtraction,
    top_k: int = 3,
) -> list[RegionScore]:
    if not extraction.region_polygons:
        return []

    h, w = cam_full.shape[:2]
    face_max = float(cam_full.max())
    if face_max <= 1e-6:
        face_max = 1.0

    scored: list[RegionScore] = []
    for name, norm_pts in extraction.region_polygons.items():
        pts_px = np.array(
            [
                [
                    np.clip(int(round(px * w)), 0, max(0, w - 1)),
                    np.clip(int(round(py * h)), 0, max(0, h - 1)),
                ]
                for px, py in norm_pts
            ],
            dtype=np.int32,
        )
        if len(pts_px) < 3:
            continue

        mask = np.zeros((h, w), dtype=np.uint8)
        hull = cv2.convexHull(pts_px)
        cv2.fillConvexPoly(mask, hull, 1)
        vals = cam_full[mask == 1]
        if vals.size == 0:
            continue
        score = float(np.mean(vals) / face_max)
        cx = float(np.clip(np.mean([p[0] for p in norm_pts]), 0.02, 0.98))
        cy = float(np.clip(np.mean([p[1] for p in norm_pts]), 0.02, 0.98))
        scored.append(
            RegionScore(
                id=f"region-{name}",
                name=name,
                score=round(min(1.0, max(0.0, score)), 3),
                anchor=(round(cx, 4), round(cy, 4)),
            )
        )

    scored.sort(key=lambda r: r.score, reverse=True)
    return scored[:top_k]


def generate_gradcam_artifacts(
    image: Image.Image,
    extraction: FaceExtraction,
    model: Any,
    device: torch.device,
    out_heatmap_path: Path,
) -> list[RegionScore]:
    fixed = ImageOps.exif_transpose(image).convert("RGB")
    img_w, img_h = fixed.size

    input_tensor = preprocess_pil_image(extraction.crop_image).unsqueeze(0).to(device)
    target_layer = model.base_model.conv_head

    with _enable_all_grads(model):
        model.eval()
        with GradCAM(model=model, target_layers=[target_layer]) as cam:
            grayscale = cam(
                input_tensor=input_tensor,
                targets=[_FakeLogitTarget()],
            )[0]

    grayscale = np.clip(grayscale.astype(np.float32), 0.0, 1.0)
    x0, y0, x1, y1 = extraction.crop_box
    crop_w = max(1, x1 - x0)
    crop_h = max(1, y1 - y0)

    resized_crop = cv2.resize(grayscale, (crop_w, crop_h), interpolation=cv2.INTER_CUBIC)
    cam_full = np.zeros((img_h, img_w), dtype=np.float32)
    cam_full[y0:y1, x0:x1] = np.clip(resized_crop, 0.0, 1.0)

    out_heatmap_path.parent.mkdir(parents=True, exist_ok=True)
    rgba_img = render_thermal_rgba(cam_full)
    rgba_img.save(out_heatmap_path, format="PNG")

    return compute_region_scores(cam_full, extraction, top_k=3)
