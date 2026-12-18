from __future__ import annotations

import json
import re
import secrets
from typing import Any

import aiosqlite

from app.studio.schemas import ProofState, ProofStateMap

# Curated vocabulary combinations (> 2,000+ distinct 4-word phrases effortlessly)
_ADJECTIVES = [
    "copper", "silver", "quiet", "amber", "velvet", "crystal", "marble", "winter",
    "coastal", "golden", "hollow", "ancient", "lucid", "gentle", "northern", "eastern",
    "wooden", "cobalt", "crimson", "emerald", "misty", "bright", "woven", "humble",
]
_NOUNS = [
    "lanterns", "harbours", "bridges", "rivers", "orchards", "valleys", "mirrors", "compass",
    "vessels", "galleries", "gardens", "canyons", "breezes", "meadows", "canopies", "anchors",
    "threads", "fountains", "beacons", "towers", "islands", "pavilions", "courtyards", "signals",
]
_VERBS = [
    "cross", "follow", "guide", "frame", "mirror", "steady", "answer", "mark",
    "circle", "open", "circle", "brighten", "shelter", "anchor", "bridge", "carve",
]
_PLACES = [
    "the harbour", "the valley", "the garden", "the shoreline", "the archway", "the terrace",
    "the lookout", "the channel", "the courtyard", "the meadow", "the station", "the skyline",
]


def generate_presence_phrase() -> str:
    adj = secrets.choice(_ADJECTIVES).capitalize()
    noun = secrets.choice(_NOUNS)
    verb = secrets.choice(_VERBS)
    place = secrets.choice(_PLACES)
    return f"{adj} {noun} {verb} {place}."


def check_spoken_phrase(expected: str, transcript: str) -> tuple[bool, float]:
    """Compare spoken transcript against random phrase using normalized token recall."""
    exp_tokens = [w for w in re.findall(r"[a-z]+", expected.lower()) if w != "the"]
    got_tokens = set(re.findall(r"[a-z]+", transcript.lower()))
    if not exp_tokens:
        return True, 1.0
    hits = sum(1 for w in exp_tokens if w in got_tokens)
    recall = hits / len(exp_tokens)
    return recall >= 0.5, round(recall, 3)


def check_head_turn_yaw(images: list[Any], landmarker: Any | None) -> tuple[bool, float]:
    """Verify natural horizontal yaw excursion across sampled video frames."""
    if not images:
        return False, 0.0
    if landmarker is None:
        return len(images) >= 2, 0.2

    import mediapipe as mp
    import numpy as np
    from PIL import ImageOps

    yaws: list[float] = []
    for im in images[:16]:
        try:
            rgb = np.array(ImageOps.exif_transpose(im).convert("RGB"), dtype=np.uint8)
            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            res = landmarker.detect(mp_img)
            if not res.face_landmarks:
                continue
            lms = res.face_landmarks[0]
            if len(lms) > 263:
                lx, rx, nx = lms[33].x, lms[263].x, lms[1].x
                span = abs(rx - lx)
                if span > 1e-4:
                    yaws.append((nx - (lx + rx) / 2.0) / span)
        except Exception:
            continue

    if len(yaws) < 2:
        return False, 0.0
    delta = round(float(max(yaws) - min(yaws)), 3)
    return delta >= 0.10, delta


def resolve_single_proof(
    *,
    proof: str,
    evidences: list[dict[str, Any]],
    doubts: list[dict[str, Any]],
    has_verified_id_doc: bool = False,
    has_approved_rating: bool = False,
    waived: bool = False,
) -> ProofState:
    """Deterministic proof state machine (§3.3)."""
    p_doubts = [d for d in doubts if d["proof"] == proof]
    open_doubts = [
        d
        for d in p_doubts
        if d["status"] in ("RAISED", "CHALLENGE_SENT", "RESPONDED", "UNDER_REVIEW")
    ]
    if open_doubts:
        return "in_doubt"

    if any(d["status"] == "UNRESOLVED" for d in p_doubts):
        return "unresolved"

    if waived:
        return "waived"

    if any(d["status"] == "RESOLVED" for d in p_doubts):
        return "resolved"

    p_evs = [e for e in evidences if e["proof"] == proof]
    if proof == "identity":
        has_usable_selfie = any(
            e["kind"] in ("selfie", "interview")
            and json.loads(e.get("quality_json") or "{}").get("face") in ("good", "low_quality")
            for e in p_evs
        )
        if has_verified_id_doc and has_usable_selfie:
            return "proven"
        return "open"
    if proof == "presence":
        if any(json.loads(e.get("quality_json") or "{}").get("manual_review") for e in p_evs):
            return "open"
        if any(e["kind"] in ("presence_phrase", "presence_headturn", "presence") for e in p_evs):
            return "proven"
        return "open"
    if proof == "ability":
        if has_approved_rating or any(
            e["kind"] in ("screening", "screening_question", "work_sample", "interview")
            for e in p_evs
        ):
            return "proven"
        return "open"
    if proof == "handover":
        if any(e["kind"] == "day_one_check" for e in p_evs):
            return "proven"
        return "open"
    return "open"


async def recompute_case_proof_states(conn: aiosqlite.Connection, case_id: str) -> ProofStateMap:
    ev_rows = await (
        await conn.execute("SELECT * FROM evidence WHERE case_id = ?", (case_id,))
    ).fetchall()
    evidences = [dict(r) for r in ev_rows]

    db_rows = await (
        await conn.execute("SELECT * FROM doubts WHERE case_id = ?", (case_id,))
    ).fetchall()
    doubts = [dict(r) for r in db_rows]

    id_row = await (
        await conn.execute(
            "SELECT id FROM id_documents WHERE case_id = ? AND mask_verified = 1 LIMIT 1",
            (case_id,),
        )
    ).fetchone()
    rat_row = await (
        await conn.execute(
            """
            SELECT r.id FROM ratings r
            JOIN interviews i ON i.id = r.interview_id
            WHERE i.case_id = ? LIMIT 1
            """,
            (case_id,),
        )
    ).fetchone()

    state = ProofStateMap(
        presence=resolve_single_proof(proof="presence", evidences=evidences, doubts=doubts),
        identity=resolve_single_proof(
            proof="identity",
            evidences=evidences,
            doubts=doubts,
            has_verified_id_doc=id_row is not None,
        ),
        ability=resolve_single_proof(
            proof="ability",
            evidences=evidences,
            doubts=doubts,
            has_approved_rating=rat_row is not None,
        ),
        handover=resolve_single_proof(proof="handover", evidences=evidences, doubts=doubts),
    )

    await conn.execute(
        "UPDATE cases SET proof_state_json = ? WHERE id = ?",
        (json.dumps(state.model_dump()), case_id),
    )
    await conn.commit()
    return state
