from __future__ import annotations

import numpy as np

from app.hiring.embeddings import l2_normalize
from app.hiring.schemas import ComparisonBand, ModalityMatchResult


def cosine_similarity(vec_a: np.ndarray, vec_b: np.ndarray) -> float:
    a = l2_normalize(vec_a)
    b = l2_normalize(vec_b)
    if a.size == 0 or b.size == 0 or a.size != b.size:
        return 0.0
    val = float(np.dot(a, b))
    return max(-1.0, min(1.0, val))


def classify_band(
    similarity: float,
    quality_a: str,
    quality_b: str,
    match_threshold: float,
    mismatch_threshold: float,
) -> tuple[ComparisonBand, str | None]:
    # Critical rule (§3.3): poor quality input never yields "mismatch", always "review"
    if quality_a != "good" or quality_b != "good":
        note = "Low recording or image quality — needs human review."
        return "review", note

    if similarity >= match_threshold:
        return "match", None
    if similarity < mismatch_threshold:
        return "mismatch", None
    return "review", "Score falls in the ambiguous review band."


def compare_modality_vectors(
    vec_a: np.ndarray | None,
    vec_b: np.ndarray | None,
    quality_a: str,
    quality_b: str,
    match_threshold: float,
    mismatch_threshold: float,
) -> ModalityMatchResult | None:
    if vec_a is None or vec_b is None or vec_a.size == 0 or vec_b.size == 0:
        if quality_a == "unavailable" and quality_b == "unavailable":
            return None
        band_if_missing: ComparisonBand = (
            "review"
            if (quality_a == "low_quality" or quality_b == "low_quality")
            else "unavailable"
        )
        return ModalityMatchResult(
            similarity=None,
            band=band_if_missing,
            quality_note="Insufficient usable signal for one or both stages.",
        )

    sim = round(cosine_similarity(vec_a, vec_b), 4)
    band, note = classify_band(
        sim,
        quality_a=quality_a,
        quality_b=quality_b,
        match_threshold=match_threshold,
        mismatch_threshold=mismatch_threshold,
    )
    return ModalityMatchResult(
        similarity=sim,
        band=band,
        quality_note=note,
    )
