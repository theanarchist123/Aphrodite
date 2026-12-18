from datetime import UTC, datetime, timedelta
from typing import Any

import aiosqlite

from app.schemas import MediaInfo, ScanReport, ScanStatusResponse


def utc_now_iso() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


class ScanRepository:
    def __init__(self, conn: aiosqlite.Connection) -> None:
        self.conn = conn

    async def recover_interrupted_scans(self) -> int:
        now = utc_now_iso()
        cur = await self.conn.execute(
            """
            UPDATE scans
            SET status = 'failed',
                error = 'server restarted',
                finished_at = ?
            WHERE status IN ('queued', 'running')
            """,
            (now,),
        )
        await self.conn.commit()
        return cur.rowcount

    async def next_case_number(self) -> str:
        if hasattr(self.conn, "pool"):
            value = await self.conn.pool.fetchval("SELECT nextval('scan_number')")
            return f"APH-{value:04d}"
        row = await (
            await self.conn.execute(
                "SELECT case_number FROM scans ORDER BY rowid DESC LIMIT 1"
            )
        ).fetchone()
        if not row or not row["case_number"]:
            return "APH-0001"
        try:
            num = int(str(row["case_number"]).split("-")[1])
        except (IndexError, ValueError):
            cnt_row = await (
                await self.conn.execute("SELECT COUNT(*) AS c FROM scans")
            ).fetchone()
            num = int(cnt_row["c"]) if cnt_row else 0
        return f"APH-{num + 1:04d}"

    async def create_scan(
        self,
        scan_id: str,
        case_number: str,
        created_at: str,
        media: MediaInfo,
    ) -> None:
        await self.conn.execute(
            """
            INSERT INTO scans (
                id, case_number, created_at, status, stage,
                media_type, filename, source_url, sha256, size_bytes, duration_s
            ) VALUES (?, ?, ?, 'queued', 'separate', ?, ?, ?, ?, ?, ?)
            """,
            (
                scan_id,
                case_number,
                created_at,
                media.type,
                media.filename,
                media.source_url,
                media.sha256,
                media.size_bytes,
                media.duration_s,
            ),
        )
        await self.conn.commit()

    async def update_stage(self, scan_id: str, status: str, stage: str) -> None:
        await self.conn.execute(
            "UPDATE scans SET status = ?, stage = ? WHERE id = ?",
            (status, stage, scan_id),
        )
        await self.conn.commit()

    async def mark_failed(self, scan_id: str, error: str) -> None:
        await self.conn.execute(
            """
            UPDATE scans
            SET status = 'failed', error = ?, finished_at = ?
            WHERE id = ?
            """,
            (error, utc_now_iso(), scan_id),
        )
        await self.conn.commit()

    async def save_complete_report(self, report: ScanReport) -> None:
        finished = utc_now_iso()
        face_score = report.face.score if report.face else None
        voice_score = report.voice.score if report.voice else None
        scam_score = report.scam.score if report.scam else None
        fused_score = report.fusion.score if report.fusion else None
        risk_tier = report.fusion.tier if report.fusion else None
        verdict = report.verdict.headline if report.verdict else None
        llm_provider = report.verdict.provider if report.verdict else None
        duration_s = report.media.duration_s

        await self.conn.execute(
            """
            UPDATE scans
            SET status = 'complete',
                stage = 'report',
                finished_at = ?,
                duration_s = COALESCE(?, duration_s),
                face_score = ?,
                voice_score = ?,
                scam_score = ?,
                fused_score = ?,
                risk_tier = ?,
                verdict = ?,
                llm_provider = ?,
                total_ms = ?,
                report_json = ?
            WHERE id = ?
            """,
            (
                finished,
                duration_s,
                face_score,
                voice_score,
                scam_score,
                fused_score,
                risk_tier,
                verdict,
                llm_provider,
                report.timings_ms.total,
                report.model_dump_json(),
                report.scan_id,
            ),
        )

        # Populate scam_hits for analytics
        await self.conn.execute("DELETE FROM scam_hits WHERE scan_id = ?", (report.scan_id,))
        if report.transcript and report.transcript.segments:
            hits: list[tuple[str, str, str]] = []
            for seg in report.transcript.segments:
                for flag in seg.flags:
                    hits.append((report.scan_id, flag.phrase.lower(), flag.category))
            if hits:
                await self.conn.executemany(
                    "INSERT INTO scam_hits (scan_id, phrase, category) VALUES (?, ?, ?)",
                    hits,
                )

        await self.conn.commit()

    async def get_scan(self, scan_id: str) -> ScanReport | ScanStatusResponse | None:
        row = await (
            await self.conn.execute("SELECT * FROM scans WHERE id = ?", (scan_id,))
        ).fetchone()
        if not row:
            return None

        if row["status"] == "complete" and row["report_json"]:
            report = ScanReport.model_validate_json(row["report_json"])
            # Merge live action_state
            done_rows = await (
                await self.conn.execute(
                    "SELECT idx, done_at FROM action_state WHERE scan_id = ?",
                    (scan_id,),
                )
            ).fetchall()
            done_indices = {int(r["idx"]) for r in done_rows if r["done_at"]}
            for idx, action in enumerate(report.actions):
                action.done = idx in done_indices
            return report

        return ScanStatusResponse(
            scan_id=row["id"],
            case_number=row["case_number"],
            status=row["status"],
            stage=row["stage"],
            error=row["error"],
            created_at=row["created_at"],
        )

    async def toggle_action(self, scan_id: str, index: int, done: bool) -> bool:
        row = await (
            await self.conn.execute(
                "SELECT report_json FROM scans WHERE id = ?", (scan_id,)
            )
        ).fetchone()
        if not row or not row["report_json"]:
            return False
        report = ScanReport.model_validate_json(row["report_json"])
        if index < 0 or index >= len(report.actions):
            raise IndexError("Action index out of range")

        if done:
            await self.conn.execute(
                """
                INSERT INTO action_state (scan_id, idx, done_at)
                VALUES (?, ?, ?)
                ON CONFLICT(scan_id, idx) DO UPDATE SET done_at = excluded.done_at
                """,
                (scan_id, index, utc_now_iso()),
            )
        else:
            await self.conn.execute(
                "DELETE FROM action_state WHERE scan_id = ? AND idx = ?",
                (scan_id, index),
            )
        await self.conn.commit()
        return True

    async def delete_scan(self, scan_id: str) -> bool:
        await self.conn.execute("DELETE FROM scam_hits WHERE scan_id = ?", (scan_id,))
        await self.conn.execute("DELETE FROM action_state WHERE scan_id = ?", (scan_id,))
        cur = await self.conn.execute("DELETE FROM scans WHERE id = ?", (scan_id,))
        await self.conn.commit()
        return cur.rowcount > 0

    async def list_history(
        self,
        tier: str | None = None,
        media: str | None = None,
        q: str | None = None,
        date_from: str | None = None,
        date_to: str | None = None,
        cursor: str | None = None,
        limit: int = 24,
    ) -> tuple[list[dict[str, Any]], str | None]:
        where: list[str] = ["status = 'complete'"]
        params: list[Any] = []

        if tier and tier.upper() != "ALL":
            where.append("risk_tier = ?")
            params.append(tier.upper())
        if media and media.lower() != "all":
            where.append("media_type = ?")
            params.append(media.lower())
        if q:
            where.append("(LOWER(filename) LIKE ? OR LOWER(case_number) LIKE ?)")
            needle = f"%{q.lower()}%"
            params.extend([needle, needle])
        if date_from:
            where.append("created_at >= ?")
            params.append(date_from)
        if date_to:
            where.append("created_at <= ?")
            params.append(date_to)
        if cursor:
            where.append("id < ?")
            params.append(cursor)

        sql = f"""
            SELECT id, case_number, created_at, media_type, filename,
                   face_score, voice_score, scam_score, fused_score,
                   risk_tier, verdict, total_ms
            FROM scans
            WHERE {' AND '.join(where)}
            ORDER BY id DESC
            LIMIT ?
        """
        params.append(limit + 1)
        rows = await (await self.conn.execute(sql, params)).fetchall()
        has_more = len(rows) > limit
        items = [dict(r) for r in rows[:limit]]
        next_cursor = items[-1]["id"] if has_more and items else None
        return items, next_cursor

    async def get_stats(self, days: int = 14) -> dict[str, Any]:
        now = datetime.now(UTC)
        start_dt = (now - timedelta(days=days)).replace(hour=0, minute=0, second=0, microsecond=0)
        prev_dt = start_dt - timedelta(days=days)
        start_iso = start_dt.isoformat().replace("+00:00", "Z")
        prev_iso = prev_dt.isoformat().replace("+00:00", "Z")

        rows = await (
            await self.conn.execute(
                """
                SELECT id, created_at, media_type, fused_score, risk_tier, total_ms
                FROM scans
                WHERE status = 'complete' AND created_at >= ?
                """,
                (start_iso,),
            )
        ).fetchall()

        prev_row = await (
            await self.conn.execute(
                """
                SELECT COUNT(*) AS c FROM scans
                WHERE status = 'complete' AND created_at >= ? AND created_at < ?
                """,
                (prev_iso, start_iso),
            )
        ).fetchone()
        prev_count = int(prev_row["c"]) if prev_row else 0

        total = len(rows)
        tiers = {"LOW": 0, "MEDIUM": 0, "HIGH": 0, "CRITICAL": 0}
        media_totals: dict[str, dict[str, int]] = {
            "video": {"total": 0, "flagged": 0},
            "audio": {"total": 0, "flagged": 0},
            "image": {"total": 0, "flagged": 0},
        }
        daily_counts: dict[str, int] = {}
        for d in range(days):
            day_key = (start_dt + timedelta(days=d + 1)).strftime("%Y-%m-%d")
            daily_counts[day_key] = 0

        timings: list[int] = []
        flagged_count = 0

        for r in rows:
            tier = r["risk_tier"] or "LOW"
            if tier in tiers:
                tiers[tier] += 1
            is_flagged = tier in ("HIGH", "CRITICAL")
            if is_flagged:
                flagged_count += 1
            mtype = r["media_type"]
            if mtype in media_totals:
                media_totals[mtype]["total"] += 1
                if is_flagged:
                    media_totals[mtype]["flagged"] += 1
            day = str(r["created_at"])[:10]
            if day in daily_counts:
                daily_counts[day] += 1
            if r["total_ms"] is not None:
                timings.append(int(r["total_ms"]))

        timings.sort()
        median_ms = timings[len(timings) // 2] if timings else 0

        scam_rows = await (
            await self.conn.execute(
                """
                SELECT sh.phrase, sh.category, COUNT(*) AS hits
                FROM scam_hits sh
                JOIN scans s ON s.id = sh.scan_id
                WHERE s.status = 'complete' AND s.created_at >= ?
                GROUP BY sh.phrase, sh.category
                ORDER BY hits DESC
                LIMIT 6
                """,
                (start_iso,),
            )
        ).fetchall()

        return {
            "days": days,
            "total_scans": total,
            "previous_period_delta": total - prev_count,
            "flagged_count": flagged_count,
            "flagged_rate": round(flagged_count / total, 4) if total else 0.0,
            "critical_count": tiers["CRITICAL"],
            "median_scan_ms": median_ms,
            "tier_distribution": tiers,
            "daily_counts": [{"date": k, "count": v} for k, v in daily_counts.items()],
            "media_breakdown": [
                {
                    "media_type": k,
                    "total": v["total"],
                    "flagged": v["flagged"],
                    "rate": round(v["flagged"] / v["total"], 4) if v["total"] else 0.0,
                }
                for k, v in media_totals.items()
            ],
            "top_scam_phrases": [dict(r) for r in scam_rows],
        }

    async def find_expired_scan_ids(self, retain_days: int) -> list[str]:
        cutoff = (
            (datetime.now(UTC) - timedelta(days=retain_days))
            .replace(microsecond=0)
            .isoformat()
            .replace("+00:00", "Z")
        )
        rows = await (
            await self.conn.execute(
                "SELECT id FROM scans WHERE created_at < ?",
                (cutoff,),
            )
        ).fetchall()
        return [str(r["id"]) for r in rows]
