from dataclasses import dataclass, field
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageOps

# MediaPipe 478-landmark region index groups
REGION_LANDMARK_INDICES: dict[str, list[int]] = {
    "eyes": [
        # Left & right eye contours + brows
        33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246,
        362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398,
        70, 63, 105, 66, 107, 336, 296, 334, 293, 300,
    ],
    "nose": [1, 2, 4, 5, 6, 19, 94, 168, 195, 197, 274, 44, 45, 275, 220, 440],
    "mouth": [
        61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0,
        37, 39, 40, 185, 78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308,
    ],
    "jaw": [
        234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152,
        377, 400, 378, 379, 365, 397, 288, 361, 323, 454,
    ],
    "forehead": [
        10, 338, 297, 332, 284, 251, 301, 300, 293, 334, 296, 336, 9,
        107, 66, 105, 63, 70, 71, 21, 54, 103, 67, 109,
    ],
    "cheeks": [
        116, 123, 147, 187, 207, 205, 36, 101, 118, 50,
        345, 352, 376, 411, 427, 425, 266, 330, 347, 280,
    ],
}


@dataclass
class FaceExtraction:
    face_found: bool
    crop_image: Image.Image
    face_box: tuple[int, int, int, int] | None  # x, y, w, h in source pixels
    crop_box: tuple[int, int, int, int]  # x0, y0, x1, y1 in source pixels
    region_polygons: dict[str, list[tuple[float, float]]] = field(default_factory=dict)


def _square_crop_with_margin(
    x: int, y: int, w: int, h: int, img_w: int, img_h: int, margin: float = 0.25
) -> tuple[int, int, int, int]:
    side = int(max(w, h) * (1.0 + 2.0 * margin))
    side = max(side, 32)
    cx = x + w / 2.0
    cy = y + h / 2.0
    x0 = int(round(cx - side / 2.0))
    y0 = int(round(cy - side / 2.0))
    x1 = x0 + side
    y1 = y0 + side

    if x0 < 0:
        x1 = min(img_w, x1 - x0)
        x0 = 0
    if y0 < 0:
        y1 = min(img_h, y1 - y0)
        y0 = 0
    if x1 > img_w:
        x0 = max(0, x0 - (x1 - img_w))
        x1 = img_w
    if y1 > img_h:
        y0 = max(0, y0 - (y1 - img_h))
        y1 = img_h

    return max(0, x0), max(0, y0), min(img_w, x1), min(img_h, y1)


def _haar_fallback_box(rgb: np.ndarray) -> tuple[int, int, int, int] | None:
    cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    clf = cv2.CascadeClassifier(cascade_path)
    if clf.empty():
        return None
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    faces = clf.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(40, 40))
    if len(faces) == 0:
        return None
    best = max(faces, key=lambda b: int(b[2]) * int(b[3]))
    return int(best[0]), int(best[1]), int(best[2]), int(best[3])


def _proportional_polygons_from_box(
    x: int, y: int, w: int, h: int, img_w: int, img_h: int
) -> dict[str, list[tuple[float, float]]]:
    def rect(rx0: float, ry0: float, rx1: float, ry1: float) -> list[tuple[float, float]]:
        return [
            ((x + rx0 * w) / img_w, (y + ry0 * h) / img_h),
            ((x + rx1 * w) / img_w, (y + ry0 * h) / img_h),
            ((x + rx1 * w) / img_w, (y + ry1 * h) / img_h),
            ((x + rx0 * w) / img_w, (y + ry1 * h) / img_h),
        ]

    return {
        "forehead": rect(0.2, 0.05, 0.8, 0.26),
        "eyes": rect(0.18, 0.27, 0.82, 0.45),
        "nose": rect(0.38, 0.42, 0.62, 0.65),
        "cheeks": rect(0.15, 0.48, 0.85, 0.72),
        "mouth": rect(0.3, 0.66, 0.7, 0.84),
        "jaw": rect(0.18, 0.75, 0.82, 0.98),
    }


def extract_primary_face(
    image: Image.Image, landmarker: Any | None = None
) -> FaceExtraction:
    fixed = ImageOps.exif_transpose(image).convert("RGB")
    img_w, img_h = fixed.size
    rgb = np.array(fixed, dtype=np.uint8)

    if landmarker is not None:
        try:
            import mediapipe as mp

            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            res = landmarker.detect(mp_img)
            if res.face_landmarks:
                # Pick largest face by bounding area
                best_lms = None
                best_area = -1.0
                best_box = (0, 0, img_w, img_h)
                for lms in res.face_landmarks:
                    xs = [p.x * img_w for p in lms]
                    ys = [p.y * img_h for p in lms]
                    x0, x1 = max(0, int(min(xs))), min(img_w, int(max(xs)))
                    y0, y1 = max(0, int(min(ys))), min(img_h, int(max(ys)))
                    area = max(0, x1 - x0) * max(0, y1 - y0)
                    if area > best_area:
                        best_area = area
                        best_lms = lms
                        best_box = (x0, y0, max(1, x1 - x0), max(1, y1 - y0))

                if best_lms is not None and best_area > 0:
                    cx0, cy0, cx1, cy1 = _square_crop_with_margin(
                        *best_box, img_w=img_w, img_h=img_h, margin=0.25
                    )
                    crop = fixed.crop((cx0, cy0, cx1, cy1))
                    polys: dict[str, list[tuple[float, float]]] = {}
                    for name, idxs in REGION_LANDMARK_INDICES.items():
                        pts = [
                            (float(best_lms[i].x), float(best_lms[i].y))
                            for i in idxs
                            if i < len(best_lms)
                        ]
                        if pts:
                            polys[name] = pts
                    return FaceExtraction(
                        face_found=True,
                        crop_image=crop,
                        face_box=best_box,
                        crop_box=(cx0, cy0, cx1, cy1),
                        region_polygons=polys,
                    )
        except Exception:
            pass

    # Fallback to Haar cascade
    haar_box = _haar_fallback_box(rgb)
    if haar_box is not None:
        cx0, cy0, cx1, cy1 = _square_crop_with_margin(
            *haar_box, img_w=img_w, img_h=img_h, margin=0.25
        )
        return FaceExtraction(
            face_found=True,
            crop_image=fixed.crop((cx0, cy0, cx1, cy1)),
            face_box=haar_box,
            crop_box=(cx0, cy0, cx1, cy1),
            region_polygons=_proportional_polygons_from_box(*haar_box, img_w=img_w, img_h=img_h),
        )

    # No face found — score full image and mark no_face
    return FaceExtraction(
        face_found=False,
        crop_image=fixed,
        face_box=None,
        crop_box=(0, 0, img_w, img_h),
        region_polygons={},
    )
