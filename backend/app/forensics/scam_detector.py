import re
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

from app.schemas import ScamFlag, ScamSummary, TranscriptSegment
from app.settings import BACKEND_DIR


@lru_cache(maxsize=1)
def load_scam_patterns(yaml_path: Path | None = None) -> dict[str, Any]:
    path = yaml_path or (BACKEND_DIR / "scam_patterns.yaml")
    if not path.exists():
        return {"categories": {}}
    with path.open("r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {"categories": {}}


def _compile_patterns(cfg: dict[str, Any]) -> dict[str, tuple[float, list[re.Pattern[str]]]]:
    compiled: dict[str, tuple[float, list[re.Pattern[str]]]] = {}
    for category, data in cfg.get("categories", {}).items():
        weight = float(data.get("weight", 0.25))
        regexes: list[re.Pattern[str]] = []
        for pat in data.get("patterns", []):
            regexes.append(re.compile(pat, re.IGNORECASE))
        compiled[category] = (weight, regexes)
    return compiled


def detect_scam_patterns(
    segments: list[TranscriptSegment],
    patterns_cfg: dict[str, Any] | None = None,
) -> tuple[list[TranscriptSegment], ScamSummary]:
    cfg = patterns_cfg or load_scam_patterns()
    compiled = _compile_patterns(cfg)

    category_counts: dict[str, int] = {
        "urgency": 0,
        "payment": 0,
        "secrecy": 0,
        "credential": 0,
        "reward": 0,
        "authority": 0,
    }
    matched_categories: set[str] = set()
    updated_segments: list[TranscriptSegment] = []

    for seg in segments:
        raw_flags: list[ScamFlag] = []
        for category, (_weight, regexes) in compiled.items():
            for regex in regexes:
                for m in regex.finditer(seg.text):
                    raw_flags.append(
                        ScamFlag(
                            start=m.start(),
                            end=m.end(),
                            phrase=seg.text[m.start() : m.end()],
                            category=category,  # type: ignore[arg-type]
                        )
                    )
                    category_counts[category] = category_counts.get(category, 0) + 1
                    matched_categories.add(category)

        # Sort and deduplicate overlapping spans cleanly
        raw_flags.sort(key=lambda fl: (fl.start, -(fl.end - fl.start)))
        deduped: list[ScamFlag] = []
        last_end = -1
        for fl in raw_flags:
            if fl.start >= last_end:
                deduped.append(fl)
                last_end = fl.end

        updated_segments.append(
            TranscriptSegment(
                id=seg.id,
                start=seg.start,
                end=seg.end,
                text=seg.text,
                flags=deduped,
            )
        )

    # Scam score = 1 - product(1 - w_c) over distinct matched categories
    prod_complement = 1.0
    for category in matched_categories:
        weight, _ = compiled[category]
        prod_complement *= max(0.0, 1.0 - weight)

    score = round(1.0 - prod_complement, 4) if matched_categories else 0.0
    return updated_segments, ScamSummary(score=score, categories=category_counts)
