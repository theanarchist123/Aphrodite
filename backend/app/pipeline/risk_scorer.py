from app.schemas import (
    AgreementType,
    FaceReport,
    FusionReport,
    RiskTier,
    SignalContribution,
    VerdictHeadline,
    VoiceReport,
)

DEFAULT_WEIGHTS = {
    "face": 0.40,
    "voice": 0.35,
    "scam": 0.15,
    "metadata": 0.10,
}


def tier_for_score(score: int) -> RiskTier:
    if score < 30:
        return "LOW"
    if score < 55:
        return "MEDIUM"
    if score < 80:
        return "HIGH"
    return "CRITICAL"


def headline_for_tier(tier: RiskTier) -> VerdictHeadline:
    return {
        "LOW": "Nothing detected",
        "MEDIUM": "Inconclusive",
        "HIGH": "Suspicious",
        "CRITICAL": "Manipulated",
    }[tier]  # type: ignore[return-value]


def compute_fusion(
    face: FaceReport | None = None,
    voice: VoiceReport | None = None,
    scam_score: float | None = None,
    meta_score: float | None = None,
    weights: dict[str, float] | None = None,
) -> FusionReport:
    w_cfg = weights or DEFAULT_WEIGHTS
    present: list[tuple[str, float, float]] = []

    f_val = face.score if (face and face.score is not None) else None
    v_val = voice.score if (voice and voice.score is not None) else None

    if f_val is not None:
        present.append(("face", float(f_val), float(w_cfg.get("face", 0.40))))
    if v_val is not None:
        present.append(("voice", float(v_val), float(w_cfg.get("voice", 0.35))))
    if scam_score is not None:
        present.append(("scam", float(scam_score), float(w_cfg.get("scam", 0.15))))
    if meta_score is not None:
        present.append(("metadata", float(meta_score), float(w_cfg.get("metadata", 0.10))))

    total_w = sum(w for _, _, w in present) or 1.0
    base_float = 100.0 * sum(val * (w / total_w) for _, val, w in present)

    contributions: list[SignalContribution] = [
        SignalContribution(
            signal=name,
            points=round(val * (w / total_w) * 100.0, 1),
        )
        for name, val, w in present
    ]

    score_float = base_float
    rules: list[str] = []

    if f_val is not None and v_val is not None and f_val >= 0.7 and v_val >= 0.7:
        rules.append("face_and_voice_synthetic")
        score_float = max(score_float, 85.0)

    av_present = [x for x in (f_val, v_val) if x is not None]
    max_av = max(av_present) if av_present else 0.0

    if scam_score is not None and scam_score >= 0.5 and max_av >= 0.6:
        rules.append("scam_with_synthetic_media")
        score_float = max(score_float, 80.0)

    # A flagged detector must never be diluted below HIGH by quiet side signals
    if max_av >= 0.5:
        rules.append("detector_flagged")
        score_float = max(score_float, 55.0)

    if max_av >= 0.9:
        rules.append("single_strong_signal")
        score_float = max(score_float, 70.0)

    present_vals = [val for _, val, _ in present]
    if present_vals and all(val < 0.2 for val in present_vals):
        rules.append("clean")
        score_float = min(score_float, 15.0)

    uplift = round(score_float - base_float, 1)
    if uplift > 0.1:
        contributions.append(SignalContribution(signal="rule_uplift", points=uplift))

    final_score = max(0, min(100, int(round(score_float))))
    tier = tier_for_score(final_score)

    agreement: AgreementType | None = None
    if f_val is not None and v_val is not None:
        f_fake = f_val >= 0.5
        v_fake = v_val >= 0.5
        if f_fake and v_fake:
            agreement = "both_fake"
        elif f_fake:
            agreement = "face_only"
        elif v_fake:
            agreement = "voice_only"
        else:
            agreement = "both_real"

    return FusionReport(
        score=final_score,
        tier=tier,
        contributions=contributions,
        rules=rules,
        agreement=agreement,
    )
