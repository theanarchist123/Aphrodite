from __future__ import annotations

import json
from typing import Any

import aiosqlite
from ulid import ULID

from app.db.repository import utc_now_iso
from app.hiring.candidate_fusion import evaluate_candidate_case
from app.hiring.schemas import (
    AuditLogRecord,
    CandidateCase,
    CandidateResponseRecord,
    CandidateStatus,
    ConsentMethod,
    ConsentRecord,
    DoppelgangerAlertRecord,
    FaceQualityReport,
    HiringStageKind,
    HiringStageRecord,
    ModalityMatchResult,
    SpeakerTurnSegment,
    StageDetectorSummary,
    StageLinkComparison,
    StageQualitySummary,
    VoiceQualityReport,
)


class HiringRepository:
    def __init__(self, conn: aiosqlite.Connection) -> None:
        self.conn = conn

    async def next_candidate_ref(self) -> str:
        if hasattr(self.conn, "pool"):
            value = await self.conn.pool.fetchval("SELECT nextval('candidate_number')")
            return f"CAN-{value:04d}"
        rows = await (
            await self.conn.execute("SELECT ref FROM candidates ORDER BY rowid DESC LIMIT 1")
        ).fetchall()
        if not rows or not rows[0]["ref"]:
            return "CAN-0001"
        try:
            num = int(str(rows[0]["ref"]).split("-")[1])
        except (IndexError, ValueError):
            cnt_row = await (
                await self.conn.execute("SELECT COUNT(*) AS c FROM candidates")
            ).fetchone()
            num = int(cnt_row["c"]) if cnt_row else 0
        return f"CAN-{num + 1:04d}"

    async def log_audit(
        self,
        candidate_id: str,
        actor: str,
        action: str,
        detail: dict[str, Any] | None = None,
    ) -> None:
        await self.conn.execute(
            """
            INSERT INTO audit_log (id, candidate_id, actor, action, detail_json, at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                str(ULID()),
                candidate_id,
                actor,
                action,
                json.dumps(detail) if detail is not None else None,
                utc_now_iso(),
            ),
        )
        await self.conn.commit()

    async def create_candidate(
        self,
        *,
        candidate_id: str,
        ref: str,
        display_name: str,
        role: str,
        pipeline_stage: str,
    ) -> CandidateCase:
        now = utc_now_iso()
        await self.conn.execute(
            """
            INSERT INTO candidates (
                id, ref, display_name, role, pipeline_stage,
                status_json, verdict_headline, summary, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                candidate_id,
                ref,
                display_name,
                role,
                pipeline_stage,
                json.dumps(["CONSISTENT"]),
                "Awaiting comparison stages",
                "Candidate dossier initialized. Record consent and add hiring stages.",
                now,
            ),
        )
        await self.log_audit(candidate_id, "recruiter", "candidate_created", {"ref": ref})
        case = await self.get_candidate(candidate_id)
        assert case is not None
        return case

    async def record_consent(
        self,
        *,
        candidate_id: str,
        method: ConsentMethod,
        notice_version: str,
        recorded_by: str,
        withdrawn: bool = False,
    ) -> CandidateCase | None:
        existing = await (
            await self.conn.execute("SELECT id FROM candidates WHERE id = ?", (candidate_id,))
        ).fetchone()
        if not existing:
            return None

        now = utc_now_iso()
        withdrawn_at = now if withdrawn else None
        await self.conn.execute(
            """
            INSERT INTO consents (
                candidate_id, method, notice_version, recorded_by, recorded_at, withdrawn_at
            )
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(candidate_id) DO UPDATE SET
              method = excluded.method,
              notice_version = excluded.notice_version,
              recorded_by = excluded.recorded_by,
              recorded_at = CASE WHEN consents.withdrawn_at IS NULL
                                  AND excluded.withdrawn_at IS NULL
                                 THEN consents.recorded_at ELSE excluded.recorded_at END,
              withdrawn_at = excluded.withdrawn_at
            """,
            (candidate_id, method, notice_version, recorded_by, now, withdrawn_at),
        )
        action = "consent_withdrawn" if withdrawn else "consent_recorded"
        await self.log_audit(
            candidate_id,
            recorded_by,
            action,
            {"method": method, "notice_version": notice_version},
        )
        return await self.get_candidate(candidate_id)

    async def get_consent(self, candidate_id: str) -> ConsentRecord:
        row = await (
            await self.conn.execute(
                "SELECT * FROM consents WHERE candidate_id = ?", (candidate_id,)
            )
        ).fetchone()
        if not row:
            return ConsentRecord(recorded=False)
        return ConsentRecord(
            recorded=True,
            method=row["method"],
            notice_version=row["notice_version"],
            recorded_by=row["recorded_by"],
            at=row["recorded_at"],
            withdrawn_at=row["withdrawn_at"],
        )

    async def create_stage(
        self,
        *,
        stage_id: str,
        candidate_id: str,
        kind: HiringStageKind,
        label: str,
        scan_id: str,
        occurred_at: str | None,
        media_type: str | None,
        referee_name: str | None = None,
        referee_company: str | None = None,
        id_last4: str | None = None,
    ) -> None:
        now = utc_now_iso()
        clean_last4 = id_last4[-4:] if id_last4 else None
        await self.conn.execute(
            """
            INSERT INTO candidate_stages (
                id, candidate_id, kind, label, scan_id, occurred_at, created_at,
                media_type, referee_name, referee_company, id_last4
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                stage_id,
                candidate_id,
                kind,
                label,
                scan_id,
                occurred_at,
                now,
                media_type,
                referee_name,
                referee_company,
                clean_last4,
            ),
        )
        await self.log_audit(
            candidate_id,
            "recruiter",
            "stage_added",
            {"stage_id": stage_id, "kind": kind, "label": label},
        )

    async def update_stage_analysis(
        self,
        *,
        stage_id: str,
        face_quality: str | None,
        voice_quality: str | None,
        candidate_speech_s: float | None,
        quality_summary: StageQualitySummary,
        detectors: list[StageDetectorSummary],
        speaker_turns: list[SpeakerTurnSegment],
        frame_urls: list[str],
    ) -> None:
        await self.conn.execute(
            """
            UPDATE candidate_stages
            SET face_quality = ?,
                voice_quality = ?,
                candidate_speech_s = ?,
                quality_json = ?,
                detectors_json = ?,
                speaker_turns_json = ?,
                frame_urls_json = ?
            WHERE id = ?
            """,
            (
                face_quality,
                voice_quality,
                candidate_speech_s,
                quality_summary.model_dump_json(),
                json.dumps([d.model_dump() for d in detectors]),
                json.dumps([t.model_dump() for t in speaker_turns]),
                json.dumps(frame_urls),
                stage_id,
            ),
        )
        await self.conn.commit()

    async def save_embedding(
        self,
        *,
        candidate_id: str,
        stage_id: str,
        modality: str,
        vector_blob: bytes,
        quality: str,
        frames_used: int | None = None,
        speech_seconds: float | None = None,
        model_name: str = "",
    ) -> None:
        await self.conn.execute(
            "DELETE FROM embeddings WHERE stage_id = ? AND modality = ?",
            (stage_id, modality),
        )
        await self.conn.execute(
            """
            INSERT INTO embeddings (
                id, candidate_id, stage_id, modality, vector_blob,
                quality, frames_used, speech_seconds, model_name, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(ULID()),
                candidate_id,
                stage_id,
                modality,
                vector_blob,
                quality,
                frames_used,
                speech_seconds,
                model_name,
                utc_now_iso(),
            ),
        )
        await self.conn.commit()

    async def get_candidate_embeddings(
        self, candidate_id: str
    ) -> list[dict[str, Any]]:
        rows = await (
            await self.conn.execute(
                """
                SELECT e.stage_id, e.modality, e.vector_blob, e.quality, s.created_at
                FROM embeddings e
                JOIN candidate_stages s ON s.id = e.stage_id
                WHERE e.candidate_id = ?
                ORDER BY s.created_at ASC
                """,
                (candidate_id,),
            )
        ).fetchall()
        return [dict(r) for r in rows]

    async def save_comparison(
        self,
        *,
        candidate_id: str,
        stage_a_id: str,
        stage_b_id: str,
        modality: str,
        similarity: float | None,
        band: str,
        quality_note: str | None,
    ) -> None:
        await self.conn.execute(
            """
            DELETE FROM comparisons
            WHERE candidate_id = ? AND stage_a_id = ? AND stage_b_id = ? AND modality = ?
            """,
            (candidate_id, stage_a_id, stage_b_id, modality),
        )
        await self.conn.execute(
            """
            INSERT INTO comparisons (
                id, candidate_id, stage_a_id, stage_b_id, modality,
                similarity, band, quality_note, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(ULID()),
                candidate_id,
                stage_a_id,
                stage_b_id,
                modality,
                similarity,
                band,
                quality_note,
                utc_now_iso(),
            ),
        )
        await self.conn.commit()

    async def recompute_candidate_status(self, candidate_id: str) -> CandidateCase | None:
        case = await self.get_candidate(candidate_id)
        if case is None:
            return None
        statuses, headline, summary, _findings = evaluate_candidate_case(
            case.stages, case.links, case.doppelgangers
        )
        await self.conn.execute(
            """
            UPDATE candidates
            SET status_json = ?, verdict_headline = ?, summary = ?
            WHERE id = ?
            """,
            (json.dumps(statuses), headline, summary, candidate_id),
        )
        await self.conn.commit()
        return await self.get_candidate(candidate_id)

    async def get_stage_row(self, candidate_id: str, stage_id: str) -> dict[str, Any] | None:
        row = await (
            await self.conn.execute(
                "SELECT * FROM candidate_stages WHERE candidate_id = ? AND id = ?",
                (candidate_id, stage_id),
            )
        ).fetchone()
        return dict(row) if row else None

    async def get_stage_by_scan_id(self, scan_id: str) -> dict[str, Any] | None:
        row = await (
            await self.conn.execute(
                "SELECT * FROM candidate_stages WHERE scan_id = ? LIMIT 1",
                (scan_id,),
            )
        ).fetchone()
        return dict(row) if row else None

    async def set_referee_verified(
        self, candidate_id: str, stage_id: str, verified: bool
    ) -> CandidateCase | None:
        existing = await self.get_stage_row(candidate_id, stage_id)
        if existing is None:
            return None
        await self.conn.execute(
            "UPDATE candidate_stages SET referee_verified = ? WHERE candidate_id = ? AND id = ?",
            (1 if verified else 0, candidate_id, stage_id),
        )
        await self.log_audit(
            candidate_id,
            "recruiter",
            "referee_verified" if verified else "referee_unverified",
            {"stage_id": stage_id},
        )
        return await self.get_candidate(candidate_id)

    async def update_stage_voice_override(
        self,
        *,
        candidate_id: str,
        stage_id: str,
        voice_quality: str,
        candidate_speech_s: float,
        quality_summary: StageQualitySummary,
        speaker_turns: list[SpeakerTurnSegment],
    ) -> None:
        await self.conn.execute(
            """
            UPDATE candidate_stages
            SET voice_quality = ?,
                candidate_speech_s = ?,
                quality_json = ?,
                speaker_turns_json = ?
            WHERE candidate_id = ? AND id = ?
            """,
            (
                voice_quality,
                candidate_speech_s,
                quality_summary.model_dump_json(),
                json.dumps([t.model_dump() for t in speaker_turns]),
                candidate_id,
                stage_id,
            ),
        )
        await self.log_audit(
            candidate_id,
            "recruiter",
            "speaker_cluster_updated",
            {"stage_id": stage_id, "candidate_speech_s": candidate_speech_s},
        )

    async def get_candidate(self, candidate_id: str) -> CandidateCase | None:
        crow = await (
            await self.conn.execute("SELECT * FROM candidates WHERE id = ?", (candidate_id,))
        ).fetchone()
        if not crow:
            return None

        consent = await self.get_consent(candidate_id)

        srows = await (
            await self.conn.execute(
                "SELECT * FROM candidate_stages WHERE candidate_id = ? ORDER BY created_at ASC",
                (candidate_id,),
            )
        ).fetchall()
        stages: list[HiringStageRecord] = []
        for r in srows:
            q_raw = json.loads(r["quality_json"] or "{}")
            quality = StageQualitySummary(
                face=r["face_quality"] or q_raw.get("face"),
                voice=r["voice_quality"] or q_raw.get("voice"),
                candidate_speech_s=(
                    r["candidate_speech_s"]
                    if r["candidate_speech_s"] is not None
                    else q_raw.get("candidate_speech_s")
                ),
                face_detail=(
                    FaceQualityReport.model_validate(q_raw["face_detail"])
                    if q_raw.get("face_detail")
                    else None
                ),
                voice_detail=(
                    VoiceQualityReport.model_validate(q_raw["voice_detail"])
                    if q_raw.get("voice_detail")
                    else None
                ),
            )
            detectors = [
                StageDetectorSummary.model_validate(d)
                for d in json.loads(r["detectors_json"] or "[]")
            ]
            turns = [
                SpeakerTurnSegment.model_validate(t)
                for t in json.loads(r["speaker_turns_json"] or "[]")
            ]
            frames = list(json.loads(r["frame_urls_json"] or "[]"))
            stages.append(
                HiringStageRecord(
                    id=r["id"],
                    kind=r["kind"],
                    label=r["label"],
                    scan_id=r["scan_id"],
                    occurred_at=r["occurred_at"],
                    created_at=r["created_at"],
                    media_type=r["media_type"],
                    quality=quality,
                    detectors=detectors,
                    speaker_turns=turns,
                    selected_speaker_role=r["selected_speaker_role"] or "candidate",
                    frame_urls=frames,
                    referee_name=r["referee_name"],
                    referee_company=r["referee_company"],
                    referee_verified=bool(r["referee_verified"]),
                    id_last4=r["id_last4"],
                )
            )

        crows = await (
            await self.conn.execute(
                "SELECT * FROM comparisons WHERE candidate_id = ? ORDER BY created_at ASC",
                (candidate_id,),
            )
        ).fetchall()
        link_map: dict[tuple[str, str], StageLinkComparison] = {}
        for cr in crows:
            key = (cr["stage_a_id"], cr["stage_b_id"])
            if key not in link_map:
                link_map[key] = StageLinkComparison(
                    id=cr["id"], a=cr["stage_a_id"], b=cr["stage_b_id"]
                )
            mod_res = ModalityMatchResult(
                similarity=cr["similarity"],
                band=cr["band"],
                quality_note=cr["quality_note"],
            )
            if cr["modality"] == "face":
                link_map[key].face = mod_res
            elif cr["modality"] == "voice":
                link_map[key].voice = mod_res
        links = list(link_map.values())

        arows = await (
            await self.conn.execute(
                """
                SELECT a.*, ca.ref AS ref_a, ca.display_name AS name_a,
                       cb.ref AS ref_b, cb.display_name AS name_b
                FROM doppelganger_alerts a
                LEFT JOIN candidates ca ON ca.id = a.candidate_a_id
                LEFT JOIN candidates cb ON cb.id = a.candidate_b_id
                WHERE a.candidate_a_id = ? OR a.candidate_b_id = ?
                ORDER BY a.created_at DESC
                """,
                (candidate_id, candidate_id),
            )
        ).fetchall()
        doppelgangers: list[DoppelgangerAlertRecord] = []
        for ar in arows:
            is_a = ar["candidate_a_id"] == candidate_id
            doppelgangers.append(
                DoppelgangerAlertRecord(
                    id=ar["id"],
                    stage=ar["stage_a_id"] if is_a else ar["stage_b_id"],
                    other_candidate_id=(
                        ar["candidate_b_id"] if is_a else ar["candidate_a_id"]
                    ),
                    other_ref=(ar["ref_b"] if is_a else ar["ref_a"]) or "CAN-?",
                    other_name=ar["name_b"] if is_a else ar["name_a"],
                    other_stage_id=ar["stage_b_id"] if is_a else ar["stage_a_id"],
                    modality=ar["modality"],
                    similarity=float(ar["similarity"]),
                    status=ar["status"],
                    note=ar["note"],
                    created_at=ar["created_at"],
                )
            )

        rrows = await (
            await self.conn.execute(
                "SELECT * FROM candidate_responses WHERE candidate_id = ? ORDER BY created_at ASC",
                (candidate_id,),
            )
        ).fetchall()
        responses = [
            CandidateResponseRecord(
                id=rr["id"],
                finding_id=rr["finding_id"],
                text=rr["text"],
                created_at=rr["created_at"],
            )
            for rr in rrows
        ]

        aurows = await (
            await self.conn.execute(
                "SELECT * FROM audit_log WHERE candidate_id = ? ORDER BY at ASC",
                (candidate_id,),
            )
        ).fetchall()
        audit_log = [
            AuditLogRecord(
                id=au["id"],
                actor=au["actor"],
                action=au["action"],
                at=au["at"],
            )
            for au in aurows
        ]

        statuses, headline, summary, findings = evaluate_candidate_case(
            stages, links, doppelgangers
        )
        case = CandidateCase(
            id=crow["id"],
            ref=crow["ref"],
            display_name=crow["display_name"],
            role=crow["role"],
            pipeline_stage=crow["pipeline_stage"],
            status=statuses,
            consent=consent,
            stages=stages,
            links=links,
            doppelgangers=doppelgangers,
            findings=findings,
            playbook=[],
            summary=summary or crow["summary"],
            verdict_headline=headline or crow["verdict_headline"],
            responses=responses,
            decision=crow["decision"],
            decided_at=crow["decided_at"],
            delete_after=crow["delete_after"],
            audit_log=audit_log,
        )
        from app.hiring.playbook import build_hiring_playbook

        case.playbook = build_hiring_playbook(case)
        return case

    async def list_candidates(
        self,
        *,
        status: CandidateStatus | None = None,
        role: str | None = None,
        q: str | None = None,
        cursor: str | None = None,
        limit: int = 30,
    ) -> tuple[list[CandidateCase], str | None]:
        sql = "SELECT id FROM candidates WHERE 1=1"
        params: list[Any] = []
        if role:
            sql += " AND LOWER(role) LIKE ?"
            params.append(f"%{role.strip().lower()}%")
        if q:
            sql += " AND (LOWER(display_name) LIKE ? OR LOWER(ref) LIKE ? OR LOWER(role) LIKE ?)"
            pat = f"%{q.strip().lower()}%"
            params.extend([pat, pat, pat])
        if cursor:
            sql += " AND created_at < ?"
            params.append(cursor)
        sql += " ORDER BY created_at DESC LIMIT ?"
        params.append(limit + 1)

        rows = await (await self.conn.execute(sql, params)).fetchall()
        items: list[CandidateCase] = []
        for r in rows:
            case = await self.get_candidate(r["id"])
            if case is None:
                continue
            if status and status not in case.status:
                continue
            items.append(case)
        next_cursor = None
        if len(items) > limit and items[limit - 1].stages:
            next_cursor = items[limit - 1].stages[0].created_at
        return items[:limit], next_cursor

    async def get_other_candidates_good_embeddings(
        self, exclude_candidate_id: str, modality: str
    ) -> list[dict[str, Any]]:
        rows = await (
            await self.conn.execute(
                """
                SELECT e.candidate_id, e.stage_id, e.modality, e.vector_blob
                FROM embeddings e
                WHERE e.candidate_id != ?
                  AND e.modality = ?
                  AND e.quality = 'good'
                  AND length(e.vector_blob) > 0
                """,
                (exclude_candidate_id, modality),
            )
        ).fetchall()
        return [dict(r) for r in rows]

    async def create_doppelganger_alert(
        self,
        *,
        candidate_a_id: str,
        stage_a_id: str,
        candidate_b_id: str,
        stage_b_id: str,
        modality: str,
        similarity: float,
    ) -> str | None:
        existing = await (
            await self.conn.execute(
                """
                SELECT id FROM doppelganger_alerts
                WHERE modality = ?
                  AND status != 'dismissed'
                  AND (
                    (candidate_a_id = ? AND candidate_b_id = ?)
                    OR (candidate_a_id = ? AND candidate_b_id = ?)
                  )
                LIMIT 1
                """,
                (
                    modality,
                    candidate_a_id,
                    candidate_b_id,
                    candidate_b_id,
                    candidate_a_id,
                ),
            )
        ).fetchone()
        if existing:
            return None

        alert_id = f"al-{str(ULID()).lower()}"
        now = utc_now_iso()
        await self.conn.execute(
            """
            INSERT INTO doppelganger_alerts (
                id, candidate_a_id, stage_a_id, candidate_b_id, stage_b_id,
                modality, similarity, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)
            """,
            (
                alert_id,
                candidate_a_id,
                stage_a_id,
                candidate_b_id,
                stage_b_id,
                modality,
                round(similarity, 4),
                now,
            ),
        )
        await self.log_audit(
            candidate_a_id,
            "system",
            "doppelganger_alert_created",
            {"alert_id": alert_id, "other_candidate_id": candidate_b_id, "modality": modality},
        )
        await self.log_audit(
            candidate_b_id,
            "system",
            "doppelganger_alert_created",
            {"alert_id": alert_id, "other_candidate_id": candidate_a_id, "modality": modality},
        )
        return alert_id

    async def list_alerts_with_nodes(
        self,
    ) -> tuple[list[DoppelgangerAlertRecord], list[dict[str, str]]]:
        arows = await (
            await self.conn.execute(
                """
                SELECT a.*, ca.ref AS ref_a, ca.display_name AS name_a, ca.role AS role_a,
                       cb.ref AS ref_b, cb.display_name AS name_b, cb.role AS role_b
                FROM doppelganger_alerts a
                LEFT JOIN candidates ca ON ca.id = a.candidate_a_id
                LEFT JOIN candidates cb ON cb.id = a.candidate_b_id
                ORDER BY a.created_at DESC
                """
            )
        ).fetchall()

        alerts: list[DoppelgangerAlertRecord] = []
        nodes_map: dict[str, dict[str, str]] = {}
        for ar in arows:
            cid_a = ar["candidate_a_id"]
            cid_b = ar["candidate_b_id"]
            nodes_map[cid_a] = {
                "id": cid_a,
                "ref": ar["ref_a"] or "CAN-?",
                "display_name": ar["name_a"] or "Candidate A",
                "role": ar["role_a"] or "",
            }
            nodes_map[cid_b] = {
                "id": cid_b,
                "ref": ar["ref_b"] or "CAN-?",
                "display_name": ar["name_b"] or "Candidate B",
                "role": ar["role_b"] or "",
            }
            alerts.append(
                DoppelgangerAlertRecord(
                    id=ar["id"],
                    stage=ar["stage_a_id"],
                    source_candidate_id=cid_a,
                    source_ref=ar["ref_a"] or "CAN-?",
                    source_name=ar["name_a"],
                    other_candidate_id=cid_b,
                    other_ref=ar["ref_b"] or "CAN-?",
                    other_name=ar["name_b"],
                    other_stage_id=ar["stage_b_id"],
                    modality=ar["modality"],
                    similarity=float(ar["similarity"]),
                    status=ar["status"],
                    note=ar["note"],
                    created_at=ar["created_at"],
                )
            )
        return alerts, list(nodes_map.values())

    async def review_alert(
        self,
        *,
        alert_id: str,
        status: str,
        note: str,
    ) -> DoppelgangerAlertRecord | None:
        row = await (
            await self.conn.execute(
                "SELECT * FROM doppelganger_alerts WHERE id = ?", (alert_id,)
            )
        ).fetchone()
        if not row:
            return None
        now = utc_now_iso()
        await self.conn.execute(
            """
            UPDATE doppelganger_alerts
            SET status = ?, note = ?, reviewed_at = ?
            WHERE id = ?
            """,
            (status, note.strip(), now, alert_id),
        )
        action = f"alert_{status}"
        await self.log_audit(
            row["candidate_a_id"], "recruiter", action, {"alert_id": alert_id, "note": note}
        )
        await self.log_audit(
            row["candidate_b_id"], "recruiter", action, {"alert_id": alert_id, "note": note}
        )
        await self.recompute_candidate_status(row["candidate_a_id"])
        await self.recompute_candidate_status(row["candidate_b_id"])

        ref_b = await (
            await self.conn.execute(
                "SELECT ref, display_name FROM candidates WHERE id = ?",
                (row["candidate_b_id"],),
            )
        ).fetchone()
        return DoppelgangerAlertRecord(
            id=row["id"],
            stage=row["stage_a_id"],
            other_candidate_id=row["candidate_b_id"],
            other_ref=ref_b["ref"] if ref_b else "CAN-?",
            other_name=ref_b["display_name"] if ref_b else None,
            other_stage_id=row["stage_b_id"],
            modality=row["modality"],
            similarity=float(row["similarity"]),
            status=status,  # type: ignore[arg-type]
            note=note.strip(),
            created_at=row["created_at"],
        )

    async def add_candidate_response(
        self, candidate_id: str, finding_id: str, text: str
    ) -> CandidateCase | None:
        exists = await (
            await self.conn.execute("SELECT id FROM candidates WHERE id = ?", (candidate_id,))
        ).fetchone()
        if not exists:
            return None
        now = utc_now_iso()
        await self.conn.execute(
            """
            INSERT INTO candidate_responses (id, candidate_id, finding_id, text, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (f"resp-{str(ULID()).lower()}", candidate_id, finding_id, text.strip(), now),
        )
        await self.log_audit(
            candidate_id,
            "candidate",
            "candidate_response_added",
            {"finding_id": finding_id},
        )
        return await self.get_candidate(candidate_id)

    async def record_decision(
        self,
        *,
        candidate_id: str,
        decision: str,
        actor: str,
        retention_days: int = 30,
    ) -> CandidateCase | None:
        from datetime import UTC, datetime, timedelta

        exists = await (
            await self.conn.execute("SELECT id FROM candidates WHERE id = ?", (candidate_id,))
        ).fetchone()
        if not exists:
            return None
        now_dt = datetime.now(UTC).replace(microsecond=0)
        now_iso = now_dt.isoformat().replace("+00:00", "Z")
        del_iso = (now_dt + timedelta(days=retention_days)).isoformat().replace("+00:00", "Z")
        await self.conn.execute(
            """
            UPDATE candidates
            SET decision = ?, decided_at = ?, delete_after = ?
            WHERE id = ?
            """,
            (decision, now_iso, del_iso, candidate_id),
        )
        await self.log_audit(
            candidate_id,
            actor,
            "decision_recorded",
            {"decision": decision, "delete_after": del_iso},
        )
        return await self.get_candidate(candidate_id)

    async def find_expired_candidate_ids(self) -> list[str]:
        now_iso = utc_now_iso()
        rows = await (
            await self.conn.execute(
                """
                SELECT id FROM candidates
                WHERE delete_after IS NOT NULL AND delete_after <= ?
                """,
                (now_iso,),
            )
        ).fetchall()
        return [str(r["id"]) for r in rows]

    async def delete_candidate_case(
        self,
        *,
        candidate_id: str,
        hiring_dir: Any,
        scans_dir: Any,
        actor: str = "recruiter",
    ) -> bool:
        import shutil

        exists = await (
            await self.conn.execute("SELECT id FROM candidates WHERE id = ?", (candidate_id,))
        ).fetchone()
        if not exists:
            return False

        scan_rows = await (
            await self.conn.execute(
                "SELECT scan_id FROM candidate_stages WHERE candidate_id = ?",
                (candidate_id,),
            )
        ).fetchall()
        scan_ids = [r["scan_id"] for r in scan_rows if r["scan_id"]]

        await self.log_audit(candidate_id, actor, "biometrics_and_case_deleted", None)
        await self.conn.execute(
            "DELETE FROM doppelganger_alerts WHERE candidate_a_id = ? OR candidate_b_id = ?",
            (candidate_id, candidate_id),
        )
        # ON DELETE CASCADE cleans candidate_stages, embeddings, comparisons, consents, responses;
        # audit_log intentionally has no FK cascade so minimal deletion record remains.
        from app.db.storage import forget
        await forget(self.conn, hiring_dir / "candidates" / candidate_id)
        for sid in scan_ids:
            await forget(self.conn, scans_dir / sid)
        await self.conn.execute("DELETE FROM candidates WHERE id = ?", (candidate_id,))
        await self.conn.commit()

        cand_media = hiring_dir / "candidates" / candidate_id
        if cand_media.exists():
            shutil.rmtree(cand_media, ignore_errors=True)
        for sid in scan_ids:
            sdir = scans_dir / sid
            if sdir.exists():
                shutil.rmtree(sdir, ignore_errors=True)
        return True

    async def get_hiring_stats(self) -> dict[str, Any]:
        cases, _ = await self.list_candidates(limit=500)
        total_candidates = len(cases)
        consistent = sum(1 for c in cases if c.status == ["CONSISTENT"])
        needs_review = sum(1 for c in cases if "NEEDS_REVIEW" in c.status)
        id_break = sum(1 for c in cases if "IDENTITY_BREAK" in c.status)
        linked = sum(1 for c in cases if "LINKED" in c.status)

        low_q_stages = sum(
            1
            for c in cases
            for s in c.stages
            if s.quality.face == "low_quality" or s.quality.voice == "low_quality"
        )

        arows = await (
            await self.conn.execute(
                "SELECT status, created_at, reviewed_at FROM doppelganger_alerts"
            )
        ).fetchall()
        alerts_open = sum(1 for r in arows if r["status"] == "open")
        alerts_dismissed = sum(1 for r in arows if r["status"] == "dismissed")
        alerts_confirmed = sum(1 for r in arows if r["status"] == "confirmed")

        from datetime import datetime

        durations_h: list[float] = []
        for r in arows:
            if r["reviewed_at"] and r["created_at"]:
                try:
                    t0 = datetime.fromisoformat(str(r["created_at"]).replace("Z", "+00:00"))
                    t1 = datetime.fromisoformat(str(r["reviewed_at"]).replace("Z", "+00:00"))
                    durations_h.append(max(0.0, (t1 - t0).total_seconds() / 3600.0))
                except ValueError:
                    pass
        durations_h.sort()
        median_h = (
            round(durations_h[len(durations_h) // 2], 1) if durations_h else 0.0
        )

        funnel_map: dict[str, dict[str, int]] = {}
        for kind in ("photo", "interview", "reference", "id_document", "joining"):
            funnel_map[kind] = {"total": 0, "breaks": 0, "reviews": 0}
        for c in cases:
            break_stage_ids = {
                lnk.b
                for lnk in c.links
                if (lnk.face and lnk.face.band == "mismatch")
                or (lnk.voice and lnk.voice.band == "mismatch")
            }
            review_stage_ids = {
                lnk.b
                for lnk in c.links
                if (lnk.face and lnk.face.band == "review")
                or (lnk.voice and lnk.voice.band == "review")
            }
            for s in c.stages:
                bucket = funnel_map.setdefault(
                    s.kind, {"total": 0, "breaks": 0, "reviews": 0}
                )
                bucket["total"] += 1
                if s.id in break_stage_ids:
                    bucket["breaks"] += 1
                if (
                    s.id in review_stage_ids
                    or s.quality.face == "low_quality"
                    or s.quality.voice == "low_quality"
                ):
                    bucket["reviews"] += 1

        return {
            "total_candidates": total_candidates,
            "consistent_count": consistent,
            "needs_review_count": needs_review,
            "identity_break_count": id_break,
            "linked_count": linked,
            "low_quality_stages": low_q_stages,
            "alerts_open": alerts_open,
            "alerts_dismissed": alerts_dismissed,
            "alerts_confirmed": alerts_confirmed,
            "median_resolve_hours": median_h,
            "stage_funnel": [
                {"kind": k, **v} for k, v in funnel_map.items() if v["total"] > 0
            ],
        }
