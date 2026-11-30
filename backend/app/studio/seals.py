from __future__ import annotations

import hashlib
import json
from typing import Any

import aiosqlite
from ulid import ULID

from app.db.repository import utc_now_iso
from app.settings import Settings
from app.studio.security import generate_seal_code, sign_payload, verify_payload_signature
from app.studio.templates import check_lookalike_domain


def initials_from_name(full_name: str) -> str:
    parts = [p for p in full_name.strip().split() if p]
    if not parts:
        return "C."
    return ".".join(p[0].upper() for p in parts[:3]) + "."


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


async def issue_workspace_seal(
    conn: aiosqlite.Connection,
    settings: Settings,
    *,
    workspace_id: str,
    seal_type: str,
    case_ref: str,
    case_id: str | None,
    candidate_name: str,
    document_text: str,
) -> tuple[str, str]:
    """Create and Ed25519-sign a non-PII seal returning (seal_id, seal_code)."""
    ws_row = await (
        await conn.execute(
            "SELECT domain, signing_privkey_enc FROM workspaces WHERE id = ?",
            (workspace_id,),
        )
    ).fetchone()
    assert ws_row is not None

    seal_id = f"seal-{str(ULID()).lower()}"
    code = generate_seal_code()
    issued_at = utc_now_iso()
    doc_hash = sha256_text(document_text)
    payload: dict[str, Any] = {
        "type": seal_type,
        "workspace_id": workspace_id,
        "domain": ws_row["domain"],
        "case_ref": case_ref,
        "issued_at": issued_at,
        "doc_hash": doc_hash,
    }
    signature = sign_payload(
        payload,
        ws_row["signing_privkey_enc"],
        settings.signing_master_key,
        settings.studio_dir,
    )
    await conn.execute(
        """
        INSERT INTO seals (
            id, workspace_id, code, type, payload_json, signature, doc_hash,
            status, candidate_initials, case_id, issued_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
        """,
        (
            seal_id,
            workspace_id,
            code,
            seal_type,
            json.dumps(payload, sort_keys=True),
            signature,
            doc_hash,
            initials_from_name(candidate_name),
            case_id,
            issued_at,
        ),
    )
    await conn.commit()
    return seal_id, code


async def verify_seal_code(conn: aiosqlite.Connection, code: str) -> dict[str, Any]:
    norm_code = code.strip().upper()
    row = await (
        await conn.execute(
            """
            SELECT s.*, w.name AS ws_name, w.domain AS ws_domain,
                   w.domain_status AS ws_domain_status, w.signing_pubkey AS ws_pubkey
            FROM seals s
            JOIN workspaces w ON w.id = s.workspace_id
            WHERE UPPER(s.code) = ?
            """,
            (norm_code,),
        )
    ).fetchone()
    if not row:
        return {
            "valid": False,
            "status": "invalid",
            "reason": "This code was not issued by any Aphrodite workspace.",
            "code": norm_code,
        }

    try:
        payload = json.loads(row["payload_json"])
    except ValueError:
        return {
            "valid": False,
            "status": "invalid",
            "reason": "Seal payload is corrupted.",
            "code": norm_code,
        }

    sig_ok = verify_payload_signature(payload, row["signature"], row["ws_pubkey"])
    if not sig_ok or payload.get("doc_hash") != row["doc_hash"]:
        return {
            "valid": False,
            "status": "invalid",
            "reason": "Cryptographic signature did not verify — this seal may have been altered.",
            "code": norm_code,
            "workspace_name": row["ws_name"],
            "domain": row["ws_domain"],
        }

    lookalike = check_lookalike_domain(row["ws_domain"])
    if row["status"] == "withdrawn":
        return {
            "valid": False,
            "status": "withdrawn",
            "reason": "This invitation or offer was withdrawn by the employer.",
            "code": norm_code,
            "workspace_name": row["ws_name"],
            "domain": row["ws_domain"],
            "domain_status": row["ws_domain_status"],
            "document_type": "Signed Offer" if row["type"] == "offer" else "Signed Invitation",
            "issued_at": row["issued_at"],
            "withdrawn_at": row["withdrawn_at"],
            "candidate_initials": row["candidate_initials"],
            "lookalike_warning": lookalike,
        }

    return {
        "valid": True,
        "status": "active",
        "code": norm_code,
        "workspace_name": row["ws_name"],
        "domain": row["ws_domain"],
        "domain_status": row["ws_domain_status"],
        "document_type": "Signed Offer" if row["type"] == "offer" else "Signed Invitation",
        "issued_at": row["issued_at"],
        "withdrawn_at": None,
        "candidate_initials": row["candidate_initials"],
        "lookalike_warning": lookalike,
    }
