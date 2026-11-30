from __future__ import annotations

import json
from typing import Any

import aiosqlite
from ulid import ULID

from app.db.repository import utc_now_iso

DOUBT_CHALLENGE_MAP: dict[str, tuple[str, list[str]]] = {
    "identity_face_mismatch": ("identity", ["rerecord_presence", "live_call"]),
    "identity_voice_mismatch": ("identity", ["rerecord_presence", "live_call", "explanation"]),
    "identity_anchor_mismatch": ("identity", ["rerecord_anchor", "live_call"]),
    "identity_shared": ("identity", ["live_call", "explanation"]),
    "presence_failed": ("presence", ["rerecord_presence", "live_call"]),
    "presence_synthetic": ("presence", ["rerecord_presence", "live_call"]),
    "human_concern": ("ability", ["explanation", "live_call"]),
    "ability_contradiction": ("ability", ["explanation", "live_call"]),
    "handover_mismatch": ("handover", ["in_person", "live_call"]),
}


async def raise_doubt_dedup(
    conn: aiosqlite.Connection,
    *,
    case_id: str,
    workspace_id: str,
    doubt_type: str,
    raised_by: str,
    evidence_ids: list[str],
    reason: str,
) -> str | None:
    """Create a doubt once per (case_id, type) while open.

    Never raises an identity doubt for low capture quality.
    """
    existing = await (
        await conn.execute(
            """
            SELECT id FROM doubts
            WHERE case_id = ? AND type = ?
              AND status IN ('RAISED', 'CHALLENGE_SENT', 'RESPONDED', 'UNDER_REVIEW')
            LIMIT 1
            """,
            (case_id, doubt_type),
        )
    ).fetchone()
    if existing:
        return None

    proof, allowed = DOUBT_CHALLENGE_MAP.get(doubt_type, ("identity", ["live_call", "explanation"]))
    doubt_id = f"dbt-{str(ULID()).lower()}"
    now = utc_now_iso()
    await conn.execute(
        """
        INSERT INTO doubts (
            id, case_id, type, proof, status, raised_by, evidence_ids_json,
            allowed_challenges_json, reason, created_at
        ) VALUES (?, ?, ?, ?, 'RAISED', ?, ?, ?, ?, ?)
        """,
        (
            doubt_id,
            case_id,
            doubt_type,
            proof,
            raised_by,
            json.dumps(evidence_ids),
            json.dumps(allowed),
            reason,
            now,
        ),
    )
    await conn.execute(
        """
        INSERT INTO insight_events (id, workspace_id, day, event, sensor, outcome, count)
        VALUES (?, ?, ?, 'doubt_raised', ?, 'open', 1)
        """,
        (str(ULID()), workspace_id, now[:10], raised_by),
    )
    await conn.commit()
    return doubt_id


def evaluate_match_to_doubt(
    *,
    modality: str,
    band: str,
    similarity: float | None,
    against_anchor: bool,
    step_label: str,
) -> tuple[str, str] | None:
    """Return (doubt_type, plain_reason) when good-quality mismatch occurs; None on low quality."""
    if band != "mismatch":
        return None
    sim_txt = f" (similarity {similarity:.2f})" if similarity is not None else ""
    if against_anchor:
        dtype = "identity_anchor_mismatch" if modality == "face" else "identity_voice_mismatch"
        return (
            dtype,
            f"{modality.title()} signal in '{step_label}' did not match identity anchor{sim_txt}.",
        )
    dtype = "identity_face_mismatch" if modality == "face" else "identity_voice_mismatch"
    return (
        dtype,
        f"{modality.title()} signal in '{step_label}' did not match earlier round{sim_txt}.",
    )


def format_candidate_friendly_reason(doubt: dict[str, Any]) -> str:
    """Ensure Passage wording stays calm and never uses 'fraud' or 'suspicious'."""
    dtype = doubt["type"]
    if "voice" in dtype:
        return (
            "We couldn't clearly confirm your voice matched across steps. "
            "This often happens with noisy microphones or room echo."
        )
    if "face" in dtype or "anchor" in dtype:
        return (
            "Lighting or angle made it hard to confirm your face matched your anchor photo. "
            "A quick fresh check or brief live call settles this."
        )
    if dtype == "presence_synthetic":
        return (
            "Camera filters or heavy video compression affected the visual check. "
            "Try recording without background blur or virtual camera filters."
        )
    if dtype == "presence_failed":
        return "We couldn't verify the spoken phrase and head turn clearly. Please try once more."
    return "One more check is needed so the team can verify this step clearly."
