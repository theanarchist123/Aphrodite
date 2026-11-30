from __future__ import annotations

import json
import statistics
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, Query

from app.studio.auth import StudioContext, require_role

router = APIRouter(tags=["studio-insights"])


def _stage_bucket(stage: str) -> str:
    s = stage.strip().lower()
    if "hired" in s:
        return "Hired"
    if "day one" in s or "day_one" in s or "offer" in s:
        return "Offer"
    if "decision" in s:
        return "Decision"
    if "interview" in s or "round" in s:
        return "Interview"
    if "proof" in s or "screen" in s:
        return "Proof Room"
    return "Invited"


@router.get("/studio/insights")
async def get_studio_insights(
    days: int = Query(default=90, ge=7, le=365),
    ctx: StudioContext = Depends(require_role("owner", "recruiter", "manager")),
):
    """Aggregate funnel, doubt lifecycle, sensor grade cards, fairness lens (>=20 rule), burden."""
    conn = ctx.repo.conn
    ws_id = ctx.workspace.id
    cutoff_day = (datetime.now(UTC) - timedelta(days=days)).strftime("%Y-%m-%d")
    cutoff_30d = (datetime.now(UTC) - timedelta(days=30)).isoformat().replace("+00:00", "Z")

    case_rows = await (
        await conn.execute(
            "SELECT * FROM cases WHERE workspace_id = ?",
            (ws_id,),
        )
    ).fetchall()
    doubt_rows = await (
        await conn.execute(
            """
            SELECT d.* FROM doubts d
            JOIN cases c ON c.id = d.case_id
            WHERE c.workspace_id = ?
            """,
            (ws_id,),
        )
    ).fetchall()
    dec_rows = await (
        await conn.execute(
            """
            SELECT dec.created_at AS dec_at, c.created_at AS case_at
            FROM decisions dec
            JOIN cases c ON c.id = dec.case_id
            WHERE c.workspace_id = ?
            """,
            (ws_id,),
        )
    ).fetchall()

    cases_open = sum(1 for c in case_rows if c["closed_at"] is None)
    doubts_open = sum(
        1
        for d in doubt_rows
        if d["status"] in ("RAISED", "CHALLENGE_SENT", "RESPONDED", "UNDER_REVIEW")
    )
    doubts_resolved_30d = sum(
        1
        for d in doubt_rows
        if d["status"] == "RESOLVED" and (d["resolved_at"] or "") >= cutoff_30d
    )

    decision_days: list[float] = []
    for dr in dec_rows:
        try:
            d0 = datetime.fromisoformat(dr["case_at"].replace("Z", "+00:00"))
            d1 = datetime.fromisoformat(dr["dec_at"].replace("Z", "+00:00"))
            decision_days.append(max(0.0, (d1 - d0).total_seconds() / 86400.0))
        except Exception:
            continue
    median_days = round(statistics.median(decision_days), 1) if decision_days else 0.0

    # 1. The Delta funnel (cumulative reach)
    order = ["Invited", "Proof Room", "Interview", "Decision", "Offer", "Hired"]
    idx_map = {name: i for i, name in enumerate(order)}
    reach = {name: 0 for name in order}
    for c in case_rows:
        b = _stage_bucket(c["stage"])
        b_idx = idx_map[b]
        for j in range(b_idx + 1):
            reach[order[j]] += 1
    total_invited = max(reach["Invited"], 1)
    delta_funnel = [
        {
            "stage": name,
            "count": reach[name],
            "pct_of_invited": round((reach[name] / total_invited) * 100, 1) if case_rows else 0.0,
        }
        for name in order
    ]

    # 2 & 3. Doubt Lifecycle & Sensor Report Cards (over `days`)
    ie_rows = await (
        await conn.execute(
            """
            SELECT sensor, event, outcome, SUM(count) AS cnt
            FROM insight_events
            WHERE workspace_id = ? AND day >= ? AND sensor IS NOT NULL
            GROUP BY sensor, event, outcome
            """,
            (ws_id, cutoff_day),
        )
    ).fetchall()
    sensor_stats: dict[str, dict[str, int]] = {}
    for r in ie_rows:
        s = r["sensor"]
        bucket = sensor_stats.setdefault(
            s, {"raised": 0, "resolved": 0, "dismissed": 0, "unresolved": 0}
        )
        ev = r["event"]
        outc = r["outcome"]
        cnt = int(r["cnt"] or 0)
        if ev == "doubt_raised":
            bucket["raised"] += cnt
        elif ev == "doubt_outcome" and outc in ("resolved", "dismissed", "unresolved"):
            bucket[outc] += cnt

    # Include any direct doubts that haven't logged insight_events yet as fallback baseline
    for d in doubt_rows:
        s = d["raised_by"]
        bucket = sensor_stats.setdefault(
            s, {"raised": 0, "resolved": 0, "dismissed": 0, "unresolved": 0}
        )
        if bucket["raised"] == 0:
            bucket["raised"] += 1

    sensor_cards: list[dict[str, Any]] = []
    for sensor, st in sorted(sensor_stats.items()):
        outcomes = st["resolved"] + st["dismissed"] + st["unresolved"]
        total_d = max(st["raised"], outcomes)
        d_rate = round(st["dismissed"] / outcomes, 3) if outcomes > 0 else 0.0
        sensor_cards.append(
            {
                "sensor": sensor,
                "total_doubts": total_d,
                "resolved": st["resolved"],
                "dismissed": st["dismissed"],
                "unresolved": st["unresolved"],
                "dismissal_rate": d_rate,
                "false_alarm_warning": outcomes > 0 and d_rate > 0.40,
            }
        )

    # 4. Fairness Lens — STRICT privacy & noise guard: suppress ANY group with count < 20
    f_rows = await (
        await conn.execute(
            """
            SELECT f.case_id, f.device, f.connection, f.self_described_json
            FROM fairness_info f
            JOIN cases c ON c.id = f.case_id
            WHERE c.workspace_id = ?
            """,
            (ws_id,),
        )
    ).fetchall()
    doubts_by_case: dict[str, list[dict[str, Any]]] = {}
    for d in doubt_rows:
        doubts_by_case.setdefault(d["case_id"], []).append(dict(d))

    cohort_cases: dict[tuple[str, str], list[str]] = {}
    for fr in f_rows:
        cid = fr["case_id"]
        if fr["device"]:
            cohort_cases.setdefault(("device", str(fr["device"])), []).append(cid)
        if fr["connection"]:
            cohort_cases.setdefault(("connection", str(fr["connection"])), []).append(cid)
        try:
            sd = json.loads(fr["self_described_json"] or "{}")
            if isinstance(sd, dict):
                for k, v in sd.items():
                    if v:
                        cohort_cases.setdefault((str(k), str(v)), []).append(cid)
        except Exception:
            pass

    visible_cohorts: list[dict[str, Any]] = []
    suppressed_count = 0
    for (dim, val), cids in sorted(cohort_cases.items()):
        unique_cids = list(dict.fromkeys(cids))
        n = len(unique_cids)
        if n < 20:
            suppressed_count += 1
            continue
        c_doubts = [d for cid in unique_cids for d in doubts_by_case.get(cid, [])]
        raised_cases = sum(1 for cid in unique_cids if doubts_by_case.get(cid))
        outcomes_n = sum(
            1 for d in c_doubts if d["status"] in ("RESOLVED", "DISMISSED", "UNRESOLVED")
        )
        dismissed_n = sum(1 for d in c_doubts if d["status"] == "DISMISSED")
        visible_cohorts.append(
            {
                "dimension": dim,
                "group": val,
                "cases_count": n,
                "doubt_rate": round(raised_cases / n, 3),
                "dismissal_rate": round(dismissed_n / outcomes_n, 3) if outcomes_n > 0 else 0.0,
            }
        )

    # 5. Candidate Burden per role
    r_rows = await (
        await conn.execute(
            "SELECT id, title, recipe_json FROM roles WHERE workspace_id = ?",
            (ws_id,),
        )
    ).fetchall()
    burden_roles: list[dict[str, Any]] = []
    for rr in r_rows:
        recipe = json.loads(rr["recipe_json"] or "{}")
        mins = sum(
            int(b.get("minutes", 0))
            for st in recipe.get("steps", [])
            for b in st.get("blocks", [])
        )
        burden_roles.append(
            {"role_id": rr["id"], "role_title": rr["title"], "median_minutes": mins}
        )

    invited_only = sum(1 for c in case_rows if _stage_bucket(c["stage"]) == "Invited")
    dropoff_pct = round((invited_only / len(case_rows)) * 100, 1) if case_rows else 0.0

    return {
        "days": days,
        "tiles": {
            "cases_open": cases_open,
            "median_days_to_decision": median_days,
            "doubts_open": doubts_open,
            "doubts_resolved_30d": doubts_resolved_30d,
        },
        "delta_funnel": delta_funnel,
        "sensor_report_card": sensor_cards,
        "fairness_lens": {
            "min_group_size": 20,
            "suppressed_groups_count": suppressed_count,
            "groups": visible_cohorts,
        },
        "burden": {
            "roles": burden_roles,
            "proof_room_dropoff_pct": dropoff_pct,
        },
    }
