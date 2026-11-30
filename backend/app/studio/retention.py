from __future__ import annotations

import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import aiosqlite
from ulid import ULID

from app.db.repository import utc_now_iso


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
    await conn.execute("DELETE FROM cases WHERE id = ?", (case_id,))
    await conn.commit()

    case_media_dir = studio_dir / "cases" / case_id
    if case_media_dir.exists():
        shutil.rmtree(case_media_dir, ignore_errors=True)
    for sid in scan_ids:
        sdir = scans_dir / sid
        if sdir.exists():
            shutil.rmtree(sdir, ignore_errors=True)


async def run_studio_retention(
    conn: aiosqlite.Connection,
    *,
    studio_dir: Path,
    scans_dir: Path,
) -> dict[str, Any]:
    """Delete expired cases & leftover temp files while preserving anonymous insights/seals."""
    now_iso = utc_now_iso()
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

    # Clean stale partial chunk folders older than 24h
    chunks_dir = studio_dir / "chunks"
    if chunks_dir.exists():
        cutoff_ts = datetime.now(UTC).timestamp() - 86400
        for p in chunks_dir.iterdir():
            try:
                if p.stat().st_mtime < cutoff_ts:
                    shutil.rmtree(p, ignore_errors=True)
            except Exception:
                pass

    return {"erased_count": len(erased_ids), "erased_case_ids": erased_ids}
