from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any

import cv2
import numpy as np
import soundfile as sf
from PIL import Image, ImageOps

from app.detectors.faces import extract_primary_face
from app.hiring.schemas import (
    FaceQualityReport,
    SpeakerRole,
    SpeakerTurnSegment,
    VoiceQualityReport,
)

logger = logging.getLogger(__name__)


def l2_normalize(vec: np.ndarray) -> np.ndarray:
    arr = np.asarray(vec, dtype=np.float32).reshape(-1)
    norm = float(np.linalg.norm(arr))
    if norm <= 1e-8:
        return arr
    return (arr / norm).astype(np.float32)


def pack_vector(vec: np.ndarray | None) -> bytes | None:
    if vec is None:
        return None
    return np.asarray(vec, dtype=np.float32).tobytes()


def unpack_vector(blob: bytes | None) -> np.ndarray:
    if not blob:
        return np.zeros((0,), dtype=np.float32)
    return np.frombuffer(blob, dtype=np.float32).copy()


def _laplacian_sharpness(crop: Image.Image) -> float:
    gray = cv2.cvtColor(np.array(crop.convert("RGB")), cv2.COLOR_RGB2GRAY)
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def _count_faces_and_frontal(
    img: Image.Image, landmarker: Any | None
) -> tuple[int, bool]:
    rgb = np.array(ImageOps.exif_transpose(img).convert("RGB"), dtype=np.uint8)
    if landmarker is not None:
        try:
            import mediapipe as mp

            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            res = landmarker.detect(mp_img)
            count = len(res.face_landmarks) if res.face_landmarks else 0
            if count == 0:
                return 0, False
            lms = res.face_landmarks[0]
            # Check yaw/frontal alignment using left eye (33), right eye (263), nose tip (1)
            if len(lms) > 263:
                lx, rx, nx = lms[33].x, lms[263].x, lms[1].x
                eye_span = abs(rx - lx)
                if eye_span > 1e-4:
                    mid = (lx + rx) / 2.0
                    yaw_ratio = abs(nx - mid) / eye_span
                    return count, yaw_ratio <= 0.35
            return count, True
        except Exception:
            pass

    cascade = cv2.CascadeClassifier(
        cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    )
    if cascade.empty():
        return 1, True
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    faces = cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(40, 40))
    return int(len(faces)), True


def _embed_face_crop_batch(
    crops: list[Image.Image], embedder: Any, device: Any
) -> list[np.ndarray]:
    if not crops or embedder is None:
        return []
    import torch

    tensors: list[torch.Tensor] = []
    for crop in crops:
        resized = crop.convert("RGB").resize((160, 160), Image.Resampling.BILINEAR)
        arr = np.asarray(resized, dtype=np.float32)
        arr = (arr - 127.5) / 128.0
        t = torch.from_numpy(arr).permute(2, 0, 1)
        tensors.append(t)
    batch = torch.stack(tensors).to(device)
    with torch.no_grad():
        vecs = embedder(batch).detach().cpu().numpy()
    return [l2_normalize(v) for v in vecs]


@dataclass
class FaceEmbeddingResult:
    vector: np.ndarray | None
    quality: FaceQualityReport
    frame_vectors: list[np.ndarray] = field(default_factory=list)
    best_frame_indices: list[int] = field(default_factory=list)


def extract_face_embedding(
    images: list[Image.Image],
    embedder: Any,
    device: Any,
    landmarker: Any | None = None,
    min_face_width_px: int = 80,
    min_blur_variance: float = 40.0,
) -> FaceEmbeddingResult:
    if not images:
        return FaceEmbeddingResult(
            vector=None,
            quality=FaceQualityReport(status="unavailable", reason="no_frames"),
        )

    reasons: list[str] = []
    candidates: list[tuple[int, float, Image.Image]] = []

    for idx, img in enumerate(images):
        face_count, is_frontal = _count_faces_and_frontal(img, landmarker)
        if face_count > 1:
            reasons.append("multiple_faces")
            continue
        ext = extract_primary_face(img, landmarker=landmarker)
        if not ext.face_found or ext.face_box is None:
            reasons.append("no_face")
            continue
        face_w = ext.face_box[2]
        if face_w < min_face_width_px:
            reasons.append("too_small")
            continue
        if not is_frontal:
            reasons.append("off_angle")
            continue
        sharp = _laplacian_sharpness(ext.crop_image)
        if sharp < min_blur_variance:
            reasons.append("too_blurry")
            continue
        candidates.append((idx, sharp, ext.crop_image))

    if not candidates:
        # Pick dominant failure reason cleanly
        top_reason = max(set(reasons), key=reasons.count) if reasons else "no_face"
        return FaceEmbeddingResult(
            vector=None,
            quality=FaceQualityReport(
                status="low_quality" if top_reason != "no_face" else "unavailable",
                frames_examined=len(images),
                frames_used=0,
                mean_sharpness=0.0,
                reason=top_reason,
            ),
        )

    candidates.sort(key=lambda c: c[1], reverse=True)
    selected = candidates[:12]
    mean_sharp = float(np.mean([c[1] for c in selected]))
    best_indices = [c[0] for c in selected[:6]]

    if embedder is None:
        return FaceEmbeddingResult(
            vector=None,
            quality=FaceQualityReport(
                status="unavailable",
                frames_examined=len(images),
                frames_used=0,
                mean_sharpness=round(mean_sharp, 2),
                reason="embedder_not_loaded",
            ),
            best_frame_indices=best_indices,
        )

    vecs = _embed_face_crop_batch([c[2] for c in selected], embedder, device)
    mean_vec = l2_normalize(np.mean(np.stack(vecs, axis=0), axis=0))
    return FaceEmbeddingResult(
        vector=mean_vec,
        quality=FaceQualityReport(
            status="good",
            frames_examined=len(images),
            frames_used=len(vecs),
            mean_sharpness=round(mean_sharp, 2),
        ),
        frame_vectors=vecs,
        best_frame_indices=best_indices,
    )


@dataclass
class VoiceEmbeddingResult:
    candidate_vector: np.ndarray | None
    interviewer_vector: np.ndarray | None
    quality: VoiceQualityReport
    turns: list[SpeakerTurnSegment] = field(default_factory=list)


def _kmeans_two_cosine(vecs: np.ndarray, iters: int = 12) -> tuple[np.ndarray, float]:
    n = len(vecs)
    if n < 2:
        return np.zeros((n,), dtype=np.int32), 1.0
    sims = vecs @ vecs.T
    # Seed centers with the most dissimilar pair
    i0, i1 = np.unravel_index(int(np.argmin(sims)), sims.shape)
    min_pair_sim = float(sims[i0, i1])
    if min_pair_sim >= 0.72:
        # Essentially single speaker
        return np.zeros((n,), dtype=np.int32), min_pair_sim

    c0 = vecs[i0].copy()
    c1 = vecs[i1].copy()
    labels = np.zeros((n,), dtype=np.int32)
    for _ in range(iters):
        s0 = vecs @ c0
        s1 = vecs @ c1
        new_labels = (s1 > s0).astype(np.int32)
        if np.array_equal(new_labels, labels):
            break
        labels = new_labels
        if np.any(labels == 0):
            c0 = l2_normalize(vecs[labels == 0].mean(axis=0))
        if np.any(labels == 1):
            c1 = l2_normalize(vecs[labels == 1].mean(axis=0))
    center_sim = float(np.dot(c0, c1))
    return labels, center_sim


def _merge_turns(
    windows: list[tuple[float, float, SpeakerRole]]
) -> list[SpeakerTurnSegment]:
    if not windows:
        return []
    merged: list[SpeakerTurnSegment] = [
        SpeakerTurnSegment(start=windows[0][0], end=windows[0][1], speaker=windows[0][2])
    ]
    for st, en, sp in windows[1:]:
        last = merged[-1]
        if last.speaker == sp and st <= last.end + 0.5:
            last.end = max(last.end, en)
        else:
            merged.append(SpeakerTurnSegment(start=st, end=en, speaker=sp))
    return merged


def extract_voice_embedding(
    wav_path: str | Any,
    embedder: Any,
    min_speech_seconds: float = 10.0,
    min_rms: float = 0.004,
    candidate_cluster_override: int | None = None,
) -> VoiceEmbeddingResult:
    try:
        wave, sr = sf.read(str(wav_path), dtype="float32")
    except Exception:
        return VoiceEmbeddingResult(
            candidate_vector=None,
            interviewer_vector=None,
            quality=VoiceQualityReport(status="unavailable", reason="unreadable_audio"),
        )

    if wave.ndim > 1:
        wave = wave.mean(axis=1)
    if sr != 16000 or len(wave) == 0:
        return VoiceEmbeddingResult(
            candidate_vector=None,
            interviewer_vector=None,
            quality=VoiceQualityReport(status="unavailable", reason="invalid_sample_rate"),
        )

    # 3-second sliding windows with 3s non-overlapping step for clean speech duration accounting
    win_samples = 3 * 16000
    voiced_windows: list[tuple[float, float, np.ndarray]] = []
    pos = 0
    while pos < len(wave):
        end = min(len(wave), pos + win_samples)
        seg = wave[pos:end]
        if len(seg) >= 16000:
            rms = float(np.sqrt(np.mean(np.square(seg))))
            if rms >= min_rms:
                voiced_windows.append(
                    (round(pos / 16000.0, 2), round(end / 16000.0, 2), seg)
                )
        pos += win_samples

    total_speech_s = round(sum(en - st for st, en, _ in voiced_windows), 2)
    if not voiced_windows:
        return VoiceEmbeddingResult(
            candidate_vector=None,
            interviewer_vector=None,
            quality=VoiceQualityReport(
                status="unavailable", candidate_speech_s=0.0, reason="no_speech"
            ),
        )

    if embedder is None:
        return VoiceEmbeddingResult(
            candidate_vector=None,
            interviewer_vector=None,
            quality=VoiceQualityReport(
                status="unavailable",
                candidate_speech_s=total_speech_s,
                reason="embedder_not_loaded",
            ),
        )

    import torch

    win_vecs: list[np.ndarray] = []
    for _, _, seg in voiced_windows:
        tensor = torch.from_numpy(seg.astype(np.float32)).unsqueeze(0)
        with torch.no_grad():
            emb = embedder.encode_batch(tensor).squeeze().detach().cpu().numpy()
        win_vecs.append(l2_normalize(emb))

    mat = np.stack(win_vecs, axis=0)
    labels, center_sim = _kmeans_two_cosine(mat)
    unique_labels = sorted(set(int(x) for x in labels))

    if len(unique_labels) == 1 or center_sim >= 0.72:
        cand_vec = l2_normalize(mat.mean(axis=0))
        turns = _merge_turns([(st, en, "candidate") for st, en, _ in voiced_windows])
        status = "good" if total_speech_s >= min_speech_seconds else "low_quality"
        reason = None if status == "good" else "insufficient_audio"
        return VoiceEmbeddingResult(
            candidate_vector=cand_vec if status == "good" else cand_vec,
            interviewer_vector=None,
            quality=VoiceQualityReport(
                status=status,
                candidate_speech_s=total_speech_s,
                interviewer_speech_s=0.0,
                speaker_clusters=1,
                reason=reason,
            ),
            turns=turns,
        )

    # Larger cluster = candidate unless recruiter explicitly overrode cluster ID
    counts = {lbl: int(np.sum(labels == lbl)) for lbl in unique_labels}
    if candidate_cluster_override in counts:
        cand_lbl = candidate_cluster_override
    else:
        cand_lbl = max(counts, key=lambda k: counts[k])
    other_lbl = [k for k in unique_labels if k != cand_lbl][0]

    cand_s = round(
        sum(
            voiced_windows[i][1] - voiced_windows[i][0]
            for i, lbl in enumerate(labels)
            if lbl == cand_lbl
        ),
        2,
    )
    int_s = round(
        sum(
            voiced_windows[i][1] - voiced_windows[i][0]
            for i, lbl in enumerate(labels)
            if lbl == other_lbl
        ),
        2,
    )

    cand_vec = l2_normalize(mat[labels == cand_lbl].mean(axis=0))
    int_vec = l2_normalize(mat[labels == other_lbl].mean(axis=0))
    turns = _merge_turns(
        [
            (
                voiced_windows[i][0],
                voiced_windows[i][1],
                "candidate" if labels[i] == cand_lbl else "interviewer",
            )
            for i in range(len(voiced_windows))
        ]
    )

    status = "good" if cand_s >= min_speech_seconds else "low_quality"
    reason = None if status == "good" else "insufficient_audio"
    return VoiceEmbeddingResult(
        candidate_vector=cand_vec,
        interviewer_vector=int_vec,
        quality=VoiceQualityReport(
            status=status,
            candidate_speech_s=cand_s,
            interviewer_speech_s=int_s,
            speaker_clusters=2,
            reason=reason,
        ),
        turns=turns,
    )
