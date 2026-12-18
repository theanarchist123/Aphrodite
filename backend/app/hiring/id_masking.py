from __future__ import annotations

import base64
import logging
import re
import time
from dataclasses import dataclass
from typing import Any

import cv2
import numpy as np
from ulid import ULID

logger = logging.getLogger(__name__)

# Verhoeff tables for 12-digit Aadhaar checksum validation
_VERHOEFF_D = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
    [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
    [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
]
_VERHOEFF_P = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
    [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
    [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
]

PAN_REGEX = re.compile(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b")

_OCR_INSTANCE: Any = None


# In-memory short-lived previews (unmasked bytes NEVER touch disk or DB)
@dataclass
class PendingIdPreview:
    preview_id: str
    case_id: str
    doc_type: str
    masked_png_bytes: bytes
    last4: str
    mask_method: str
    mask_verified: bool
    doc_recognized: bool
    validation_warnings: list[str]
    detector_flags: list[dict[str, Any]]
    created_ts: float
    boxes_norm: list[list[float]]


_PENDING_PREVIEWS: dict[str, PendingIdPreview] = {}


def is_valid_verhoeff(digits: str) -> bool:
    clean = re.sub(r"\D", "", digits)
    if len(clean) != 12:
        return False
    c = 0
    for i, ch in enumerate(reversed(clean)):
        c = _VERHOEFF_D[c][_VERHOEFF_P[i % 8][int(ch)]]
    return c == 0


def _get_ocr():
    global _OCR_INSTANCE
    if _OCR_INSTANCE is None:
        from rapidocr_onnxruntime import RapidOCR

        _OCR_INSTANCE = RapidOCR(
            intra_op_num_threads=1,
            inter_op_num_threads=1,
            det_limit_type="max",
            det_limit_side_len=960,
            rec_batch_num=1,
        )
    return _OCR_INSTANCE


def _run_ocr_boxes(rgb: np.ndarray) -> list[tuple[list[list[float]], str]]:
    try:
        ocr = _get_ocr()
        result, _ = ocr(rgb)
        if not result:
            return []
        return [(item[0], str(item[1])) for item in result if len(item) >= 2]
    except Exception as exc:
        logger.warning("RapidOCR pass failed: %s", exc)
        return []


def _find_qr_rects(bgr: np.ndarray) -> list[tuple[int, int, int, int]]:
    rects: list[tuple[int, int, int, int]] = []
    det = cv2.QRCodeDetector()
    try:
        ok, _decoded, points, _ = det.detectAndDecodeMulti(bgr)
        if ok and points is not None:
            for poly in points:
                xs = [int(p[0]) for p in poly]
                ys = [int(p[1]) for p in poly]
                rects.append((min(xs), min(ys), max(xs), max(ys)))
    except Exception:
        pass
    if not rects:
        try:
            _text, points, _ = det.detectAndDecode(bgr)
            if points is not None:
                poly = points[0] if points.ndim == 3 else points
                xs = [int(p[0]) for p in poly]
                ys = [int(p[1]) for p in poly]
                rects.append((min(xs), min(ys), max(xs), max(ys)))
        except Exception:
            pass
    return rects


def _extract_aadhaar_targets(
    ocr_items: list[tuple[list[list[float]], str]],
) -> tuple[list[tuple[int, int, int, int]], str]:
    """Identify rects covering the first 8 digits of any 12-digit / 16-digit UID/VID."""
    rects: list[tuple[int, int, int, int]] = []
    last4 = ""

    # 1. Check single boxes containing 12 or 16 digits
    for box, text in ocr_items:
        digits = re.sub(r"\D", "", text)
        if len(digits) == 12 and is_valid_verhoeff(digits):
            xs = [p[0] for p in box]
            ys = [p[1] for p in box]
            x0, x1 = min(xs), max(xs)
            y0, y1 = min(ys), max(ys)
            mask_x1 = int(round(x0 + (x1 - x0) * 0.68))
            rects.append((int(x0) - 4, int(y0) - 4, mask_x1 + 4, int(y1) + 4))
            last4 = digits[-4:]
        elif len(digits) == 16:
            xs = [p[0] for p in box]
            ys = [p[1] for p in box]
            x0, x1 = min(xs), max(xs)
            y0, y1 = min(ys), max(ys)
            mask_x1 = int(round(x0 + (x1 - x0) * 0.76))
            rects.append((int(x0) - 4, int(y0) - 4, mask_x1 + 4, int(y1) + 4))
            if not last4:
                last4 = digits[-4:]

    # 2. Check adjacent 4-digit chunk tokens (common on Aadhaar layouts: "1234" "5678" "9012")
    four_chunks: list[tuple[float, float, float, float, float, str]] = []
    for box, text in ocr_items:
        for m in re.finditer(r"\b(\d{4})\b", text):
            xs = [p[0] for p in box]
            ys = [p[1] for p in box]
            four_chunks.append(
                (min(xs), min(ys), max(xs), max(ys), (min(ys) + max(ys)) / 2.0, m.group(1))
            )
    four_chunks.sort(key=lambda t: (round(t[4] / 25), t[0]))
    for i in range(len(four_chunks) - 2):
        a, b, c = four_chunks[i], four_chunks[i + 1], four_chunks[i + 2]
        if abs(a[4] - b[4]) < 30 and abs(b[4] - c[4]) < 30:
            candidate = a[5] + b[5] + c[5]
            if is_valid_verhoeff(candidate):
                # Paint solid black over the first 2 chunks (8 digits), leaving chunk c visible
                rects.append(
                    (
                        int(a[0]) - 6,
                        int(min(a[1], b[1])) - 4,
                        int(b[2]) + 6,
                        int(max(a[3], b[3])) + 4,
                    )
                )
                last4 = c[5]

    return rects, last4


def mask_id_image_in_memory(
    *,
    case_id: str,
    doc_type: str,
    image_bytes: bytes,
    manual_boxes_norm: list[list[float]] | None = None,
    last4_override: str | None = None,
    detector_flags: list[dict[str, Any]] | None = None,
) -> PendingIdPreview:
    """Mask Aadhaar numbers & QR codes strictly in RAM before any image is persisted."""
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None:
        raise ValueError("Could not decode uploaded ID image.")
    h, w = bgr.shape[:2]
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)

    ocr_items = _run_ocr_boxes(rgb)
    masked = bgr.copy()
    qr_rects = _find_qr_rects(bgr) if doc_type == "aadhaar" else []

    last4 = (last4_override or "").strip()[-4:]
    paint_rects: list[tuple[int, int, int, int]] = []
    mask_method = "manual" if manual_boxes_norm else "auto"
    full_text_upper = " ".join(t.upper() for _b, t in ocr_items)
    full_text_lower = full_text_upper.lower()
    validation_warnings: list[str] = []
    doc_recognized = False

    if doc_type == "aadhaar":
        uid_rects, found_last4 = _extract_aadhaar_targets(ocr_items)
        if found_last4 and not last4:
            last4 = found_last4
        paint_rects.extend(uid_rects)
        paint_rects.extend(qr_rects)
        aadhaar_kw = any(
            kw in full_text_lower
            for kw in (
                "aadhaar",
                "uidai",
                "unique identification",
                "government",
                "dob",
                "year of birth",
                "male",
                "female",
            )
        )
        doc_recognized = bool(uid_rects or qr_rects or aadhaar_kw)
        if not doc_recognized:
            validation_warnings.append(
                "No Aadhaar number, QR code, or Aadhaar text detected — confirm you "
                "uploaded a front photo of your Aadhaar card."
            )
    else:
        # PAN: extract last4 only from PAN regex match (never store full PAN)
        pan_m = PAN_REGEX.search(full_text_upper)
        if pan_m and not last4:
            last4 = pan_m.group(0)[-4:]
        pan_kw = any(
            kw in full_text_lower for kw in ("income tax", "permanent account", "govt. of india")
        )
        doc_recognized = bool(pan_m is not None or pan_kw)
        if not doc_recognized:
            validation_warnings.append(
                "No valid PAN number (e.g. ABCDE1234F) or PAN card text detected — "
                "confirm you uploaded a PAN card photo."
            )

    if manual_boxes_norm:
        for bx in manual_boxes_norm:
            if len(bx) == 4:
                x0 = int(max(0.0, min(1.0, bx[0])) * w)
                y0 = int(max(0.0, min(1.0, bx[1])) * h)
                x1 = int(max(0.0, min(1.0, bx[2])) * w)
                y1 = int(max(0.0, min(1.0, bx[3])) * h)
                paint_rects.append((min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)))

    for x0, y0, x1, y1 in paint_rects:
        cv2.rectangle(
            masked,
            (max(0, x0), max(0, y0)),
            (min(w - 1, x1), min(h - 1, y1)),
            (0, 0, 0),
            thickness=-1,
        )

    # Verification pass on masked output
    mask_verified = True
    if doc_type == "aadhaar":
        masked_rgb = cv2.cvtColor(masked, cv2.COLOR_BGR2RGB)
        rem_ocr = _run_ocr_boxes(masked_rgb)
        rem_uid_rects, _ = _extract_aadhaar_targets(rem_ocr)
        rem_qr_rects = _find_qr_rects(masked)
        # Verified iff no full Verhoeff 12-digit UID or QR remains AND mask rects exist
        if rem_uid_rects or rem_qr_rects:
            mask_verified = False
        elif not paint_rects:
            # Never auto-verify if OCR couldn't find digits/bars on Aadhaar
            mask_verified = False
    else:
        mask_verified = bool(doc_recognized or (manual_boxes_norm and last4))

    ok, png_buf = cv2.imencode(".png", masked)
    if not ok:
        raise ValueError("Failed to encode masked ID preview.")
    masked_bytes = png_buf.tobytes()

    if not last4:
        last4 = "----"

    boxes_norm = [
        [
            round(max(0, x0) / w, 4),
            round(max(0, y0) / h, 4),
            round(min(w, x1) / w, 4),
            round(min(h, y1) / h, 4),
        ]
        for x0, y0, x1, y1 in paint_rects
    ]

    preview_id = f"prv-{str(ULID()).lower()}"
    preview = PendingIdPreview(
        preview_id=preview_id,
        case_id=case_id,
        doc_type=doc_type,
        masked_png_bytes=masked_bytes,
        last4=last4,
        mask_method=mask_method,
        mask_verified=mask_verified,
        doc_recognized=doc_recognized,
        validation_warnings=validation_warnings,
        detector_flags=detector_flags or [],
        created_ts=time.time(),
        boxes_norm=boxes_norm,
    )
    _prune_expired_previews()
    for key, old in list(_PENDING_PREVIEWS.items()):
        if old.case_id == case_id:
            _PENDING_PREVIEWS.pop(key, None)
    _PENDING_PREVIEWS[preview_id] = preview
    return preview


def get_pending_preview(preview_id: str, case_id: str) -> PendingIdPreview | None:
    _prune_expired_previews()
    prv = _PENDING_PREVIEWS.get(preview_id)
    if prv is None or prv.case_id != case_id:
        return None
    return prv


def consume_pending_preview(preview_id: str, case_id: str) -> PendingIdPreview | None:
    prv = get_pending_preview(preview_id, case_id)
    if prv is not None:
        _PENDING_PREVIEWS.pop(preview_id, None)
    return prv


def preview_to_data_url(masked_png_bytes: bytes) -> str:
    b64 = base64.b64encode(masked_png_bytes).decode("ascii")
    return f"data:image/png;base64,{b64}"


def _prune_expired_previews(ttl_seconds: int = 600) -> None:
    cutoff = time.time() - ttl_seconds
    expired = [k for k, v in _PENDING_PREVIEWS.items() if v.created_ts < cutoff]
    for k in expired:
        _PENDING_PREVIEWS.pop(k, None)
