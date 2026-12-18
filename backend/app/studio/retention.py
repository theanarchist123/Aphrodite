from __future__ import annotations

import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import aiosqlite
from ulid import ULID

from app.db.repository import utc_now_iso
from app.db.storage import forget


async def schedule_case_close(
    conn: aiosqlite.Connection,
    case_id: str,
    *,
    retention_days: int = 30,
) -> str:
    now_dt = datetime.now(UTC).replace(microsecond=0)
    now_iso = now_dt.isoformat().replace("+00:00", "Z")
    del_iso = (now_dt + timedelta(days=retention_days)).isoformat().replace("+00:00", "Z")
    await conn.execute(
        """
        UPDATE cases
        SET closed_at = COALESCE(closed_at, ?),
            delete_after = ?
        WHERE id = ?
        """,
        (now_iso, del_iso, case_id),
    )
    await conn.commit()
    return del_iso


async def _erase_single_case(
    conn: aiosqlite.Connection,
    *,
    case_id: str,
    case_ref: str,
    workspace_id: str,
    studio_dir: Path,
    scans_dir: Path,
    reason_action: str = "case_erased_30d_retention",
) -> None:
    ev_rows = await (
        await conn.execute(
            "SELECT scan_id FROM evidence WHERE case_id = ? AND scan_id IS NOT NULL",
            (case_id,),
        )
    ).fetchall()
    scan_ids = [r["scan_id"] for r in ev_rows if r["scan_id"]]

    # Redact candidate initials on seals while keeping signature verifiable
    await conn.execute(
        "UPDATE seals SET candidate_initials = NULL, case_id = NULL WHERE case_id = ?",
        (case_id,),
    )
    # Clean non-cascading tables pointing by case_id
    await conn.execute("DELETE FROM case_embeddings WHERE case_id = ?", (case_id,))
    await conn.execute("DELETE FROM case_comparisons WHERE case_id = ?", (case_id,))
    await conn.execute("DELETE FROM embeddings WHERE case_id = ?", (case_id,))
    await conn.execute("DELETE FROM comparisons WHERE case_id = ?", (case_id,))
    # Redact any personal detail JSON in old audit entries for this case, keep action/ref/date
    await conn.execute(
        "UPDATE audit_log SET detail_json = NULL, target = ? WHERE case_id = ?",
        (case_ref, case_id),
    )
    await conn.execute(
        """
        INSERT INTO audit_log (
            id, candidate_id, actor, action, detail_json, at, workspace_id, case_id, target
        ) VALUES (?, ?, 'retention_worker', ?, NULL, ?, ?, ?, ?)
        """,
        (str(ULID()), case_id, reason_action, utc_now_iso(), workspace_id, case_id, case_ref),
    )
    # Ensure cascading deletes apply even on standalone SQLite connections,
    # and explicitly clear child PII tables before deleting the case row.
    await conn.execute("PRAGMA foreign_keys = ON")
    await conn.execute(
        "DELETE FROM ladder_marks WHERE interview_id IN "
        "(SELECT id FROM interviews WHERE case_id = ?)",
        (case_id,),
    )
    await conn.execute(
        "DELETE FROM ratings WHERE interview_id IN "
        "(SELECT id FROM interviews WHERE case_id = ?)",
        (case_id,),
    )
    await conn.execute(
        "DELETE FROM questions WHERE claim_id IN "
        "(SELECT id FROM claims WHERE case_id = ?)",
        (case_id,),
    )
    await conn.execute(
        "DELETE FROM challenges WHERE doubt_id IN "
        "(SELECT id FROM doubts WHERE case_id = ?)",
        (case_id,),
    )
    for tbl in (
        "offers",
        "decisions",
        "interviews",
        "claims",
        "doubts",
        "id_documents",
        "evidence",
        "fairness_info",
        "accommodations",
        "case_consents",
    ):
        await conn.execute(f"DELETE FROM {tbl} WHERE case_id = ?", (case_id,))
    await forget(conn, studio_dir / "cases" / case_id)
    for sid in scan_ids:
        await forget(conn, scans_dir / sid)
    await conn.execute("DELETE FROM cases WHERE id = ?", (case_id,))
    await conn.commit()

    case_media_dir = studio_dir / "cases" / case_id
    if case_media_dir.exists():
        shutil.rmtree(case_media_dir, ignore_errors=True)
    for sid in scan_ids:
        sdir = scans_dir / sid
        if sdir.exists():
            shutil.rmtree(sdir, ignore_errors=True)


async def slim_case_to_day_one_capsule(
    conn: aiosqlite.Connection,
    *,
    case_id: str,
    case_ref: str,
    workspace_id: str,
    studio_dir: Path,
) -> None:
    """Slim an accepted long-lead offer case down to the Day One Capsule (§8.16).

    Retains: masked ID doc, anchor/selfie/best-interview face embedding, signed offer & seal.
    Deletes: raw interview/screening media, resumes, claims, questions, interviews, ratings.
    """
    await conn.execute("PRAGMA foreign_keys = ON")

    best_emb = await (
        await conn.execute(
            """
            SELECT ce.evidence_id FROM case_embeddings ce
            JOIN evidence ev ON ev.id = ce.evidence_id
            WHERE ce.case_id = ? AND ce.modality = 'face' AND ce.quality = 'good'
            ORDER BY CASE WHEN ev.kind IN ('identity_anchor', 'selfie') THEN 0 ELSE 1 END,
                     ev.created_at DESC
            LIMIT 1
            """,
            (case_id,),
        )
    ).fetchone()
    keep_ev_ids: set[str] = set()
    if best_emb:
        keep_ev_ids.add(best_emb["evidence_id"])
    anchor_rows = await (
        await conn.execute(
            "SELECT id FROM evidence WHERE case_id = ? AND kind IN ('identity_anchor', 'selfie')",
            (case_id,),
        )
    ).fetchall()
    for ar in anchor_rows:
        keep_ev_ids.add(ar["id"])

    # Delete non-capsule child records & voice embeddings
    await conn.execute(
        "DELETE FROM case_embeddings WHERE case_id = ? AND modality != 'face'",
        (case_id,),
    )
    await conn.execute(
        "DELETE FROM ladder_marks WHERE interview_id IN "
        "(SELECT id FROM interviews WHERE case_id = ?)",
        (case_id,),
    )
    await conn.execute(
        "DELETE FROM ratings WHERE interview_id IN "
        "(SELECT id FROM interviews WHERE case_id = ?)",
        (case_id,),
    )
    await conn.execute(
        "DELETE FROM questions WHERE claim_id IN (SELECT id FROM claims WHERE case_id = ?)",
        (case_id,),
    )
    await conn.execute("DELETE FROM interviews WHERE case_id = ?", (case_id,))
    await conn.execute("DELETE FROM claims WHERE case_id = ?", (case_id,))

    all_evs = await (
        await conn.execute("SELECT id FROM evidence WHERE case_id = ?", (case_id,))
    ).fetchall()
    for er in all_evs:
        eid = er["id"]
        if eid not in keep_ev_ids:
            await conn.execute("DELETE FROM evidence WHERE id = ?", (eid,))
            ev_path = studio_dir / "cases" / case_id / "evidence" / eid
            await forget(conn, ev_path)
            if ev_path.exists():
                shutil.rmtree(ev_path, ignore_errors=True)

    res_dir = studio_dir / "cases" / case_id / "resume"
    await forget(conn, res_dir)
    if res_dir.exists():
        shutil.rmtree(res_dir, ignore_errors=True)

    now = utc_now_iso()
    await conn.execute(
        "UPDATE cases SET resume_path = NULL, slimmed_at = ? WHERE id = ?",
        (now, case_id),
    )
    await conn.execute(
        """
        INSERT INTO audit_log (
            id, candidate_id, actor, action, detail_json, at, workspace_id, case_id, target
        ) VALUES (?, ?, 'retention_worker', 'day_one_capsule_slimmed', NULL, ?, ?, ?, ?)
        """,
        (str(ULID()), case_id, now, workspace_id, case_id, case_ref),
    )
    await conn.commit()


async def run_studio_retention(
    conn: aiosqlite.Connection,
    *,
    studio_dir: Path,
    scans_dir: Path,
) -> dict[str, Any]:
    """Delete expired cases & slim long-lead accepted offers to Day One Capsule."""
    now_iso = utc_now_iso()

    # 1. Slim down due long-lead offers (>30d away joining) before full expiry
    slim_rows = await (
        await conn.execute(
            """
            SELECT id, ref, workspace_id FROM cases
            WHERE slim_due_at IS NOT NULL AND slim_due_at <= ?
              AND slimmed_at IS NULL AND closed_at IS NULL
            """,
            (now_iso,),
        )
    ).fetchall()
    slimmed_ids: list[str] = []
    for sr in slim_rows:
        await slim_case_to_day_one_capsule(
            conn,
            case_id=sr["id"],
            case_ref=sr["ref"],
            workspace_id=sr["workspace_id"],
            studio_dir=studio_dir,
        )
        slimmed_ids.append(sr["id"])

    # 2. Full erasure for closed / expired cases
    rows = await (
        await conn.execute(
            """
            SELECT id, ref, workspace_id FROM cases
            WHERE delete_after IS NOT NULL AND delete_after <= ?
            """,
            (now_iso,),
        )
    ).fetchall()

    erased_ids: list[str] = []
    for r in rows:
        await _erase_single_case(
            conn,
            case_id=r["id"],
            case_ref=r["ref"],
            workspace_id=r["workspace_id"],
            studio_dir=studio_dir,
            scans_dir=scans_dir,
        )
        erased_ids.append(r["id"])

    # 3. Clean stale partial chunk folders older than 24h
    chunks_dir = studio_dir / "chunks"
    partials = list(chunks_dir.glob("*"))
    partials.extend((studio_dir / "cases").glob("*/chunks/*/*"))
    if partials:
        cutoff_ts = datetime.now(UTC).timestamp() - 86400
        for p in partials:
            try:
                if p.stat().st_mtime < cutoff_ts:
                    shutil.rmtree(p, ignore_errors=True)
            except Exception:
                pass

    return {
        "slimmed_count": len(slimmed_ids),
        "slimmed_case_ids": slimmed_ids,
        "erased_count": len(erased_ids),
        "erased_case_ids": erased_ids,
    }
