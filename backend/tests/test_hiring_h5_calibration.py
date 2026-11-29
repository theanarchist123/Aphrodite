import csv
from pathlib import Path

from scripts.calibrate_hiring import (
    evaluate_calibration,
    format_report_table,
    load_manifest_csv,
)


def test_calibration_per_group_and_low_quality_safety(tmp_path: Path):
    manifest = tmp_path / "pairs.csv"
    rows = [
        # Group A: daylight / studio
        ("p1", "face", "true", "daylight", "good", "good", "0.91"),
        ("p2", "face", "true", "daylight", "good", "good", "0.82"),
        ("p3", "face", "false", "daylight", "good", "good", "0.31"),
        ("p4", "face", "false", "daylight", "good", "good", "0.28"),
        # Group B: dim webcam + accent — same-person clip with low quality & very low score
        ("p5", "face", "true", "dim_webcam", "low_quality", "good", "0.22"),
        ("p6", "face", "true", "dim_webcam", "good", "good", "0.80"),
        ("p7", "face", "false", "dim_webcam", "good", "good", "0.40"),
        ("p8", "voice", "true", "accented_mic", "low_quality", "good", "0.18"),
        ("p9", "voice", "true", "accented_mic", "good", "good", "0.78"),
    ]
    with manifest.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(
            ["pair_id", "modality", "same_person", "group", "quality_a", "quality_b", "similarity"]
        )
        w.writerows(rows)

    pairs = load_manifest_csv(manifest)
    assert len(pairs) == 9

    report = evaluate_calibration(pairs, match_threshold=0.75, mismatch_threshold=0.55)
    assert report["overall"]["false_match_rate"] == 0.0
    # Low quality same-person clips must produce ZERO false mismatches across every subgroup
    assert report["overall"]["false_mismatch_rate"] == 0.0
    assert report["by_group"]["dim_webcam"]["false_mismatch_rate"] == 0.0
    assert report["by_group"]["accented_mic"]["false_mismatch_rate"] == 0.0
    assert report["by_group"]["dim_webcam"]["review_rate"] > 0.0

    table = format_report_table(report)
    assert "OVERALL" in table
    assert "dim_webcam" in table
    assert "Recommended:" in table
