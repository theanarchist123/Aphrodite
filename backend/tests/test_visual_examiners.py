import pytest

from app.detectors.synthetic_detector import calibrate
from app.detectors.visual import VisualScores, heatmap_note
from app.llm.template import build_template_report
from app.pipeline.risk_scorer import compute_fusion
from app.schemas import DetectorScore, FaceReport, MediaInfo, ScanReport


def _detector(detector_id: str, flagged: bool) -> DetectorScore:
    return DetectorScore(
        id=detector_id,
        name="AI-image examiner" if detector_id.endswith("genai") else "Deepfake examiner",
        looks_for="Test input",
        raw_score=0.99 if flagged else 0.01,
        threshold=0.9,
        flagged=flagged,
    )


@pytest.mark.parametrize("raw", [0.0, 0.5, 0.826, 0.8999999])
def test_calibrate_keeps_scores_below_threshold_unflagged(raw):
    assert calibrate(raw, 0.9) < 0.5


@pytest.mark.parametrize("raw", [0.9, 0.983, 1.0])
def test_calibrate_flags_scores_at_or_above_threshold(raw):
    assert 0.5 <= calibrate(raw, 0.9) <= 1.0


@pytest.mark.parametrize("visual", [0.5, 0.62, 0.89])
def test_flagged_detector_is_never_diluted_below_high(visual):
    result = compute_fusion(face=FaceReport(score=visual), meta_score=0.0)
    assert result.tier in ("HIGH", "CRITICAL")
    assert "detector_flagged" in result.rules


def test_heatmap_only_explains_the_deepfake_examiner():
    def visual(deepfake: bool, genai: bool) -> VisualScores:
        detectors = [
            _detector("detector-deepfake", deepfake),
            _detector("detector-genai", genai),
        ]
        return VisualScores(0.5, [0.5], detectors, [0.5])

    assert heatmap_note(visual(True, False)) is None
    assert "AI-image examiner flagged" in heatmap_note(visual(False, True))
    assert "did not flag" in heatmap_note(visual(False, False))


def test_low_result_never_claims_authenticity():
    report = ScanReport(
        scan_id="01VISUALTEST",
        case_number="APH-0001",
        status="running",
        created_at="2026-11-29T12:00:00Z",
        media=MediaInfo(
            type="image", filename="a.jpg", mime="image/jpeg", size_bytes=1, sha256="a" * 64
        ),
        face=FaceReport(score=0.01, detectors=[_detector("detector-deepfake", False)]),
        fusion=compute_fusion(face=FaceReport(score=0.01), meta_score=0.0),
    )
    verdict, _ = build_template_report(report)
    assert verdict.headline == "Nothing detected"
    assert "does not prove it is authentic" in verdict.summary
