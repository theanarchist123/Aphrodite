"""Calibrate and audit Aphrodite Hiring similarity thresholds across groups.

Usage:
    python scripts/calibrate_hiring.py --manifest path/to/pairs.csv

Manifest CSV columns:
    pair_id,modality,same_person,group,quality_a,quality_b,similarity
or path columns (`path_a`, `path_b`) when running full model extraction.
Outputs overall TAR/FMR/false-mismatch/review metrics plus a per-group table.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.hiring.matching import classify_band  # noqa: E402
from app.hiring.schemas import QualityStatus  # noqa: E402


@dataclass
class CalibrationPair:
    pair_id: str
    modality: str
    same_person: bool
    group: str
    quality_a: QualityStatus
    quality_b: QualityStatus
    similarity: float


def compute_band_metrics(
    pairs: list[CalibrationPair],
    match_threshold: float,
    mismatch_threshold: float,
) -> dict[str, Any]:
    same_total = sum(1 for p in pairs if p.same_person)
    diff_total = sum(1 for p in pairs if not p.same_person)

    true_matches = 0
    false_mismatches = 0
    false_matches = 0
    review_count = 0

    for p in pairs:
        band, _ = classify_band(
            p.similarity,
            quality_a=p.quality_a,
            quality_b=p.quality_b,
            match_threshold=match_threshold,
            mismatch_threshold=mismatch_threshold,
        )
        if band == "review":
            review_count += 1
        if p.same_person:
            if band == "match":
                true_matches += 1
            elif band == "mismatch":
                false_mismatches += 1
        else:
            if band == "match":
                false_matches += 1

    return {
        "n": len(pairs),
        "same_total": same_total,
        "diff_total": diff_total,
        "true_match_rate": round(true_matches / same_total, 4) if same_total else 0.0,
        "false_mismatch_rate": round(false_mismatches / same_total, 4) if same_total else 0.0,
        "false_match_rate": round(false_matches / diff_total, 4) if diff_total else 0.0,
        "review_rate": round(review_count / len(pairs), 4) if pairs else 0.0,
    }


def evaluate_calibration(
    pairs: list[CalibrationPair],
    *,
    match_threshold: float,
    mismatch_threshold: float,
) -> dict[str, Any]:
    overall = compute_band_metrics(pairs, match_threshold, mismatch_threshold)
    groups = sorted({p.group or "default" for p in pairs})
    by_group = {
        g: compute_band_metrics(
            [p for p in pairs if (p.group or "default") == g],
            match_threshold,
            mismatch_threshold,
        )
        for g in groups
    }

    # Recommend thresholds targeting FMR <= 2% and lowest false_mismatch_rate
    best = None
    for m_step in range(60, 90, 2):
        m_th = round(m_step / 100.0, 2)
        for mm_step in range(35, min(m_step - 5, 70), 5):
            mm_th = round(mm_step / 100.0, 2)
            met = compute_band_metrics(pairs, m_th, mm_th)
            if met["false_match_rate"] <= 0.02:
                score = met["true_match_rate"] - 2.0 * met["false_mismatch_rate"]
                if best is None or score > best[0]:
                    best = (score, m_th, mm_th, met)

    recommended = (
        {
            "match_threshold": best[1],
            "mismatch_threshold": best[2],
            "metrics": best[3],
        }
        if best is not None
        else {
            "match_threshold": match_threshold,
            "mismatch_threshold": mismatch_threshold,
            "metrics": overall,
        }
    )

    return {
        "match_threshold": match_threshold,
        "mismatch_threshold": mismatch_threshold,
        "overall": overall,
        "by_group": by_group,
        "recommended": recommended,
    }


def split_volunteer_calibration(
    pairs: list[CalibrationPair],
    *,
    train_volunteers: int = 14,
    eval_volunteers: int = 6,
    initial_match: float = 0.75,
    initial_mismatch: float = 0.55,
) -> dict[str, Any]:
    """Perform provisional 14/6 volunteer train/eval split (MASTER_PLAN.md §14.2)."""
    volunteers = sorted({p.group or p.pair_id for p in pairs})
    total_v = len(volunteers)
    if total_v >= train_volunteers + eval_volunteers:
        train_ids = set(volunteers[:train_volunteers])
        eval_ids = set(volunteers[train_volunteers : train_volunteers + eval_volunteers])
    else:
        ratio = train_volunteers / (train_volunteers + eval_volunteers)
        cut = max(1, int(round(total_v * ratio)))
        train_ids = set(volunteers[:cut])
        eval_ids = set(volunteers[cut:]) or train_ids

    train_pairs = [p for p in pairs if (p.group or p.pair_id) in train_ids]
    eval_pairs = [p for p in pairs if (p.group or p.pair_id) in eval_ids]

    train_report = evaluate_calibration(
        train_pairs, match_threshold=initial_match, mismatch_threshold=initial_mismatch
    )
    rec_m = float(train_report["recommended"]["match_threshold"])
    rec_mm = float(train_report["recommended"]["mismatch_threshold"])
    eval_metrics = compute_band_metrics(eval_pairs, rec_m, rec_mm)

    return {
        "split": {"train_volunteers": len(train_ids), "eval_volunteers": len(eval_ids)},
        "provisional_thresholds": {"match_threshold": rec_m, "mismatch_threshold": rec_mm},
        "train_report": train_report,
        "heldout_eval": eval_metrics,
        "note": (
            f"Thresholds fitted on {len(train_ids)} train cohorts and evaluated cleanly "
            f"on {len(eval_ids)} held-out cohorts."
        ),
    }


def load_manifest_csv(csv_path: Path) -> list[CalibrationPair]:
    pairs: list[CalibrationPair] = []
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for idx, row in enumerate(reader):
            same_raw = str(row.get("same_person", "")).strip().lower()
            same = same_raw in ("1", "true", "yes", "same")
            qa = str(row.get("quality_a", "good")).strip() or "good"
            qb = str(row.get("quality_b", "good")).strip() or "good"
            pairs.append(
                CalibrationPair(
                    pair_id=str(row.get("pair_id") or f"pair-{idx + 1}"),
                    modality=str(row.get("modality") or "face").strip(),
                    same_person=same,
                    group=str(row.get("group") or "default").strip(),
                    quality_a=qa,  # type: ignore[arg-type]
                    quality_b=qb,  # type: ignore[arg-type]
                    similarity=float(row["similarity"]),
                )
            )
    return pairs


def format_report_table(report: dict[str, Any]) -> str:
    lines = [
        f"Thresholds: match>={report['match_threshold']} mismatch<{report['mismatch_threshold']}",
        "| Group | N | TAR | False Mismatch | FMR | Review |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    rows = [("OVERALL", report["overall"])] + list(report["by_group"].items())
    for name, m in rows:
        lines.append(
            f"| {name} | {m['n']} | {m['true_match_rate']:.1%} | "
            f"{m['false_mismatch_rate']:.1%} | {m['false_match_rate']:.1%} | "
            f"{m['review_rate']:.1%} |"
        )
    rec = report["recommended"]
    lines.append(
        f"Recommended: match>={rec['match_threshold']} mismatch<{rec['mismatch_threshold']}"
    )
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Calibrate Aphrodite Hiring thresholds.")
    parser.add_argument("--manifest", type=Path, required=True, help="Labelled pairs CSV path")
    parser.add_argument("--match-threshold", type=float, default=0.75)
    parser.add_argument("--mismatch-threshold", type=float, default=0.55)
    parser.add_argument("--out-json", type=Path, default=None)
    parser.add_argument(
        "--split-volunteers",
        action="store_true",
        help="Run provisional 14/6 volunteer train/eval threshold calibration",
    )
    args = parser.parse_args()

    pairs = load_manifest_csv(args.manifest)
    if args.split_volunteers:
        report = split_volunteer_calibration(
            pairs, initial_match=args.match_threshold, initial_mismatch=args.mismatch_threshold
        )
        print(json.dumps(report, indent=2))
    else:
        report = evaluate_calibration(
            pairs,
            match_threshold=args.match_threshold,
            mismatch_threshold=args.mismatch_threshold,
        )
        print(format_report_table(report))
    if args.out_json is not None:
        args.out_json.write_text(json.dumps(report, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
