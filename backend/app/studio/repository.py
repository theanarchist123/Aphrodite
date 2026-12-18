from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from typing import Any

import aiosqlite
from ulid import ULID

from app.db.repository import utc_now_iso
from app.errors import AppError
from app.settings import Settings
from app.studio.schemas import (
    AuditEventOut,
    DevEmailOut,
    MembershipOut,
    ProofStateMap,
    TodayDialItem,
    TodayDocketItem,
    TodayResponse,
    UserOut,
    WorkspaceOut,
    WorkspaceRole,
)
from app.studio.security import generate_ed25519_keypair, hash_token


class StudioRepository:
    def __init__(self, conn: aiosqlite.Connection, settings: Settings) -> None:
        self.conn = conn
        self.settings = settings

    async def write_audit(
        self,
        *,
        workspace_id: str | None,
        case_id: str | None,
        actor: str,
        action: str,
        target: str | None = None,
        detail: dict[str, Any] | None = None,
    ) -> None:
        await self.conn.execute(
            """
            INSERT INTO audit_log (
                id, candidate_id, actor, action, detail_json, at, workspace_id, case_id, target
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(ULID()),
                case_id or workspace_id or "system",
                actor,
                action,
                json.dumps(detail) if detail is not None else None,
                utc_now_iso(),
                workspace_id,
                case_id,
                target,
            ),
        )
        await self.conn.commit()

    async def list_audit(
        self, *, workspace_id: str, case_id: str | None = None, limit: int = 100
    ) -> list[AuditEventOut]:
        if case_id:
            rows = await (
                await self.conn.execute(
                    """
                    SELECT * FROM audit_log
                    WHERE (workspace_id = ? OR workspace_id IS NULL) AND case_id = ?
                    ORDER BY at DESC LIMIT ?
                    """,
                    (workspace_id, case_id, limit),
                )
            ).fetchall()
        else:
            rows = await (
                await self.conn.execute(
                    """
                    SELECT * FROM audit_log
                    WHERE workspace_id = ?
                    ORDER BY at DESC LIMIT ?
                    """,
                    (workspace_id, limit),
                )
            ).fetchall()
        out: list[AuditEventOut] = []
        for r in rows:
            detail = None
            if r["detail_json"]:
                try:
                    detail = json.loads(r["detail_json"])
                except ValueError:
                    detail = None
            out.append(
                AuditEventOut(
                    id=r["id"],
                    workspace_id=r["workspace_id"],
                    case_id=r["case_id"],
                    actor=r["actor"],
                    action=r["action"],
                    target=r["target"],
                    detail=detail,
                    at=r["at"],
                )
            )
        return out

    async def get_workspace(self, workspace_id: str) -> WorkspaceOut | None:
        row = await (
            await self.conn.execute("SELECT * FROM workspaces WHERE id = ?", (workspace_id,))
        ).fetchone()
        if not row:
            return None
        charter = {}
        try:
            charter = json.loads(row["charter_json"] or "{}")
        except ValueError:
            charter = {}
        return WorkspaceOut(
            id=row["id"],
            name=row["name"],
            domain=row["domain"],
            domain_status=row["domain_status"],
            verify_token=row["verify_token"],
            verified_at=row["verified_at"],
            signing_pubkey=row["signing_pubkey"],
            charter=charter,
            created_at=row["created_at"],
        )

    async def ensure_default_workspace_for_user(
        self,
        *,
        email: str,
        name: str | None = None,
        workspace_name: str | None = None,
    ) -> tuple[UserOut, WorkspaceOut, WorkspaceRole]:
        clean_email = email.strip().lower()
        urow = await (
            await self.conn.execute("SELECT * FROM users WHERE email = ?", (clean_email,))
        ).fetchone()
        now = utc_now_iso()
        if not urow:
            uid = str(ULID())
            display = (name or clean_email.split("@")[0].replace(".", " ").title()).strip()
            await self.conn.execute(
                """
                INSERT INTO users (id, email, name, created_at, last_seen_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (uid, clean_email, display, now, now),
            )
            user = UserOut(id=uid, email=clean_email, name=display)
        else:
            uid = urow["id"]
            await self.conn.execute(
                "UPDATE users SET last_seen_at = ? WHERE id = ?", (now, uid)
            )
            user = UserOut(id=uid, email=clean_email, name=urow["name"])

        mrow = await (
            await self.conn.execute(
                "SELECT workspace_id, role FROM memberships WHERE user_id = ? LIMIT 1",
                (uid,),
            )
        ).fetchone()
        if mrow:
            ws = await self.get_workspace(mrow["workspace_id"])
            assert ws is not None
            await self.conn.commit()
            return user, ws, mrow["role"]

        # Create a workspace for this first sign-in user as owner
        ws_id = f"ws-{str(ULID()).lower()}"
        domain = clean_email.split("@")[-1] if "@" in clean_email else "company.local"
        ws_title = (workspace_name or domain.split(".")[0].title()).strip() or "My Workspace"
        pub_pem, priv_enc = generate_ed25519_keypair(
            self.settings.signing_master_key, self.settings.studio_dir
        )
        verify_token = f"aphrodite-verify-{str(ULID()).lower()[:12]}"
        default_charter = {
            "summary": (
                f"{ws_title} uses Aphrodite for proof-based hiring. Automated sensors "
                "raise doubts only; humans make every hiring decision."
            ),
            "retention_days": 30,
            "contact": clean_email,
        }
        await self.conn.execute(
            """
            INSERT INTO workspaces (
                id, name, domain, domain_status, verify_token, signing_pubkey,
                signing_privkey_enc, charter_json, created_at
            ) VALUES (?, ?, ?, 'unverified', ?, ?, ?, ?, ?)
            """,
            (
                ws_id,
                ws_title,
                domain,
                verify_token,
                pub_pem,
                priv_enc,
                json.dumps(default_charter),
                now,
            ),
        )
        await self.conn.execute(
            """
            INSERT INTO memberships (workspace_id, user_id, role, created_at)
            VALUES (?, ?, 'owner', ?)
            """,
            (ws_id, uid, now),
        )
        await self.conn.commit()
        ws = await self.get_workspace(ws_id)
        assert ws is not None
        return user, ws, "owner"

    async def create_magic_link(self, email: str, raw_token: str) -> None:
        now = datetime.now(UTC).replace(microsecond=0)
        exp = (now + timedelta(minutes=30)).isoformat().replace("+00:00", "Z")
        await self.conn.execute(
            """
            INSERT INTO magic_links (id, email, token_hash, expires_at, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                str(ULID()),
                email.strip().lower(),
                hash_token(raw_token),
                exp,
                now.isoformat().replace("+00:00", "Z"),
            ),
        )
        await self.conn.commit()

    async def check_magic_link(self, raw_token: str) -> tuple[str, str]:
        row = await (
            await self.conn.execute(
                "SELECT id, email, used_at, expires_at FROM magic_links WHERE token_hash = ?",
                (hash_token(raw_token.strip()),),
            )
        ).fetchone()
        if not row:
            raise AppError(
                "invalid_token", "We couldn't recognize this link. Request a new sign-in email.",
                status_code=401,
            )
        if row["used_at"] is not None:
            raise AppError(
                "link_used", "This link was already used. Request a new link to sign in again.",
                status_code=401,
            )
        if row["expires_at"] <= utc_now_iso():
            raise AppError(
                "link_expired", "This link expired after 30 minutes. Request a new sign-in email.",
                status_code=401,
            )
        return row["id"], row["email"]

    async def create_session(
        self, *, link_id: str, user_id: str, workspace_id: str, raw_token: str, ttl_hours: int
    ) -> str:
        now = datetime.now(UTC).replace(microsecond=0)
        exp = (now + timedelta(hours=ttl_hours)).isoformat().replace("+00:00", "Z")
        # Claim once and commit with the session, even if two browsers submit together.
        stamp = now.isoformat().replace("+00:00", "Z")
        try:
            claim = await self.conn.execute(
                "UPDATE magic_links SET used_at = ? "
                "WHERE id = ? AND used_at IS NULL AND expires_at > ?",
                (stamp, link_id, stamp),
            )
            if claim.rowcount != 1:
                raise AppError(
                    "link_unavailable", "This link is no longer available. Request another link.",
                    status_code=401,
                )
            await self.conn.execute(
                """
                INSERT INTO sessions (id, user_id, workspace_id, token_hash, expires_at, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (str(ULID()), user_id, workspace_id, hash_token(raw_token), exp, stamp),
            )
            await self.conn.commit()
        except BaseException:
            await self.conn.rollback()
            raise
        return exp

    async def get_session_context(
        self, raw_token: str
    ) -> tuple[UserOut, WorkspaceOut, WorkspaceRole] | None:
        th = hash_token(raw_token)
        row = await (
            await self.conn.execute(
                """
                SELECT s.workspace_id, s.expires_at, u.id AS uid, u.email, u.name, m.role
                FROM sessions s
                JOIN users u ON u.id = s.user_id
                JOIN memberships m ON m.user_id = u.id AND m.workspace_id = s.workspace_id
                WHERE s.token_hash = ?
                """,
                (th,),
            )
        ).fetchone()
        if not row:
            return None
        if str(row["expires_at"]) < utc_now_iso():
            return None
        ws = await self.get_workspace(row["workspace_id"])
        if ws is None:
            return None
        return (
            UserOut(id=row["uid"], email=row["email"], name=row["name"]),
            ws,
            row["role"],
        )

    async def delete_session(self, raw_token: str) -> None:
        await self.conn.execute(
            "DELETE FROM sessions WHERE token_hash = ?", (hash_token(raw_token),)
        )
        await self.conn.commit()

    async def list_members(self, workspace_id: str) -> list[MembershipOut]:
        rows = await (
            await self.conn.execute(
                """
                SELECT m.workspace_id, m.user_id, m.role, u.email, u.name
                FROM memberships m
                JOIN users u ON u.id = m.user_id
                WHERE m.workspace_id = ?
                ORDER BY m.created_at ASC
                """,
                (workspace_id,),
            )
        ).fetchall()
        return [
            MembershipOut(
                workspace_id=r["workspace_id"],
                user_id=r["user_id"],
                email=r["email"],
                name=r["name"],
                role=r["role"],
            )
            for r in rows
        ]

    async def add_or_update_member(
        self, *, workspace_id: str, email: str, name: str, role: WorkspaceRole
    ) -> MembershipOut:
        clean_email = email.strip().lower()
        now = utc_now_iso()
        urow = await (
            await self.conn.execute("SELECT * FROM users WHERE email = ?", (clean_email,))
        ).fetchone()
        if urow:
            uid = urow["id"]
        else:
            uid = str(ULID())
            await self.conn.execute(
                "INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)",
                (uid, clean_email, name.strip() or clean_email, now),
            )
        await self.conn.execute(
            """
            INSERT INTO memberships (workspace_id, user_id, role, created_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(workspace_id, user_id) DO UPDATE SET role = excluded.role
            """,
            (workspace_id, uid, role, now),
        )
        await self.conn.commit()
        user_row = await (
            await self.conn.execute("SELECT email, name FROM users WHERE id = ?", (uid,))
        ).fetchone()
        assert user_row is not None
        return MembershipOut(
            workspace_id=workspace_id,
            user_id=uid,
            email=user_row["email"],
            name=user_row["name"],
            role=role,
        )

    async def patch_member_role(
        self, *, workspace_id: str, user_id: str, role: WorkspaceRole
    ) -> MembershipOut | None:
        row = await (
            await self.conn.execute(
                """
                SELECT m.*, u.email, u.name FROM memberships m
                JOIN users u ON u.id = m.user_id
                WHERE m.workspace_id = ? AND m.user_id = ?
                """,
                (workspace_id, user_id),
            )
        ).fetchone()
        if not row:
            return None
        await self.conn.execute(
            "UPDATE memberships SET role = ? WHERE workspace_id = ? AND user_id = ?",
            (role, workspace_id, user_id),
        )
        await self.conn.commit()
        return MembershipOut(
            workspace_id=workspace_id,
            user_id=user_id,
            email=row["email"],
            name=row["name"],
            role=role,
        )

    async def patch_workspace(
        self,
        *,
        workspace_id: str,
        name: str | None = None,
        domain: str | None = None,
        charter: dict | None = None,
    ) -> WorkspaceOut | None:
        ws = await self.get_workspace(workspace_id)
        if ws is None:
            return None
        new_name = name.strip() if name else ws.name
        new_domain = domain.strip().lower() if domain else ws.domain
        new_status = "unverified" if (domain and new_domain != ws.domain) else ws.domain_status
        new_charter = charter if charter is not None else ws.charter
        await self.conn.execute(
            """
            UPDATE workspaces
            SET name = ?, domain = ?, domain_status = ?, charter_json = ?
            WHERE id = ?
            """,
            (new_name, new_domain, new_status, json.dumps(new_charter), workspace_id),
        )
        await self.conn.commit()
        return await self.get_workspace(workspace_id)

    async def list_dev_emails(self, limit: int = 30) -> list[DevEmailOut]:
        rows = await (
            await self.conn.execute(
                "SELECT * FROM dev_emails ORDER BY created_at DESC LIMIT ?", (limit,)
            )
        ).fetchall()
        return [
            DevEmailOut(
                id=r["id"],
                to_email=r["to_email"],
                subject=r["subject"],
                body_text=r["body_text"],
                link_url=r["link_url"],
                created_at=r["created_at"],
            )
            for r in rows
        ]

    async def migrate_legacy_rows(self) -> int:
        """One-time migration of legacy `candidates` rows into a 'Legacy' workspace."""
        rows = await (await self.conn.execute("SELECT * FROM candidates")).fetchall()
        if not rows:
            return 0
        # Ensure Legacy workspace + role exist
        ws_id = "ws-legacy"
        ws = await self.get_workspace(ws_id)
        now = utc_now_iso()
        if ws is None:
            pub_pem, priv_enc = generate_ed25519_keypair(
                self.settings.signing_master_key, self.settings.studio_dir
            )
            await self.conn.execute(
                """
                INSERT INTO workspaces (
                    id, name, domain, domain_status, signing_pubkey, signing_privkey_enc,
                    charter_json, created_at
                ) VALUES (?, 'Legacy Imports', 'legacy.local', 'unverified', ?, ?, '{}', ?)
                """,
                (ws_id, pub_pem, priv_enc, now),
            )
        role_cache: dict[str, str] = {}
        migrated = 0
        for c in rows:
            case_exists = await (
                await self.conn.execute("SELECT id FROM cases WHERE id = ?", (c["id"],))
            ).fetchone()
            if case_exists:
                continue
            r_title = str(c["role"] or "General Role")
            if r_title not in role_cache:
                existing_role = await (
                    await self.conn.execute(
                        "SELECT id FROM roles WHERE workspace_id = ? AND title = ?",
                        (ws_id, r_title),
                    )
                ).fetchone()
                if existing_role:
                    role_cache[r_title] = existing_role["id"]
                else:
                    rid = f"role-{str(ULID()).lower()}"
                    await self.conn.execute(
                        """
                        INSERT INTO roles (id, workspace_id, title, team, status, created_at)
                        VALUES (?, ?, ?, 'Legacy', 'open', ?)
                        """,
                        (rid, ws_id, r_title, now),
                    )
                    role_cache[r_title] = rid
            await self.conn.execute(
                """
                INSERT INTO cases (
                    id, workspace_id, role_id, ref, candidate_name, candidate_email,
                    stage, delete_after, created_at, closed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    c["id"],
                    ws_id,
                    role_cache[r_title],
                    c["ref"],
                    c["display_name"],
                    f"{c['ref'].lower()}@legacy.local",
                    c["pipeline_stage"] or "Applied",
                    c["delete_after"],
                    c["created_at"],
                    c["decided_at"],
                ),
            )
            migrated += 1
        await self.conn.commit()
        return migrated

    async def get_today_summary(self, workspace_id: str) -> TodayResponse:
        # Doubt items & ready-for-decision & day-one checks in this workspace
        drows = await (
            await self.conn.execute(
                """
                SELECT d.*, c.ref AS case_ref, c.candidate_name, c.proof_state_json,
                       r.title AS role_title
                FROM doubts d
                JOIN cases c ON c.id = d.case_id
                JOIN roles r ON r.id = c.role_id
                WHERE c.workspace_id = ?
                  AND d.status IN ('RAISED', 'CHALLENGE_SENT', 'RESPONDED', 'UNDER_REVIEW')
                ORDER BY d.created_at DESC
                """,
                (workspace_id,),
            )
        ).fetchall()
        docket: list[TodayDocketItem] = []
        for dr in drows:
            ps = ProofStateMap.model_validate_json(dr["proof_state_json"] or "{}")
            is_resp = dr["status"] == "RESPONDED"
            docket.append(
                TodayDocketItem(
                    id=dr["id"],
                    kind="challenge_response" if is_resp else "doubt",
                    case_id=dr["case_id"],
                    case_ref=dr["case_ref"],
                    candidate_name=dr["candidate_name"],
                    role_title=dr["role_title"],
                    proof_state=ps,
                    reason=dr["reason"],
                    action_label="Review response" if is_resp else "Open in Doubt Desk",
                    action_to="/studio/doubts",
                )
            )
        recent = await self.list_audit(workspace_id=workspace_id, limit=8)

        # Populate Day Dial: scheduled interviews + pending challenge deadlines
        dial: list[TodayDialItem] = []
        iv_rows = await (
            await self.conn.execute(
                """
                SELECT i.id, i.step, i.scheduled_at, i.case_id, c.candidate_name
                FROM interviews i
                JOIN cases c ON c.id = i.case_id
                WHERE c.workspace_id = ? AND i.status = 'scheduled'
                ORDER BY COALESCE(i.scheduled_at, i.created_at) ASC
                LIMIT 10
                """,
                (workspace_id,),
            )
        ).fetchall()
        for iv in iv_rows:
            dial.append(
                TodayDialItem(
                    id=iv["id"],
                    kind="interview",
                    label=f"{iv['step']} · {iv['candidate_name']}",
                    case_id=iv["case_id"],
                    scheduled_at=iv["scheduled_at"] or utc_now_iso(),
                )
            )
        ch_rows = await (
            await self.conn.execute(
                """
                SELECT ch.id, ch.deadline, d.case_id, c.candidate_name
                FROM challenges ch
                JOIN doubts d ON d.id = ch.doubt_id
                JOIN cases c ON c.id = d.case_id
                WHERE c.workspace_id = ? AND ch.status = 'SENT'
                ORDER BY ch.deadline ASC
                LIMIT 10
                """,
                (workspace_id,),
            )
        ).fetchall()
        for ch in ch_rows:
            dial.append(
                TodayDialItem(
                    id=ch["id"],
                    kind="challenge_deadline",
                    label=f"Challenge due · {ch['candidate_name']}",
                    case_id=ch["case_id"],
                    scheduled_at=ch["deadline"],
                )
            )

        return TodayResponse(
            docket=docket,
            dial=dial,
            recent_resolutions=recent,
            open_doubts_count=len(drows),
        )
