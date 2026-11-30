from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage
from typing import Protocol

import aiosqlite
from ulid import ULID

from app.db.repository import utc_now_iso
from app.settings import Settings

logger = logging.getLogger(__name__)


class EmailSender(Protocol):
    async def send(
        self,
        *,
        to_email: str,
        subject: str,
        body_text: str,
        link_url: str | None = None,
    ) -> None: ...


class DevEmailSender:
    """Dev email sender logging messages and storing them in `dev_emails` for `/dev/inbox`."""

    def __init__(self, conn: aiosqlite.Connection) -> None:
        self.conn = conn

    async def send(
        self,
        *,
        to_email: str,
        subject: str,
        body_text: str,
        link_url: str | None = None,
    ) -> None:
        logger.info(
            "DEV EMAIL to=%s subject=%r link=%s body=%s",
            to_email,
            subject,
            link_url,
            body_text,
        )
        await self.conn.execute(
            """
            INSERT INTO dev_emails (id, to_email, subject, body_text, link_url, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (str(ULID()), to_email.lower().strip(), subject, body_text, link_url, utc_now_iso()),
        )
        await self.conn.commit()


class SmtpEmailSender:
    """SMTP email sender when SMTP settings are configured."""

    def __init__(self, settings: Settings, fallback_dev: DevEmailSender) -> None:
        self.settings = settings
        self.fallback_dev = fallback_dev

    async def send(
        self,
        *,
        to_email: str,
        subject: str,
        body_text: str,
        link_url: str | None = None,
    ) -> None:
        await self.fallback_dev.send(
            to_email=to_email, subject=subject, body_text=body_text, link_url=link_url
        )
        if not self.settings.smtp_host.strip():
            return
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = self.settings.smtp_from
        msg["To"] = to_email
        msg.set_content(f"{body_text}\n\n{link_url or ''}".strip())
        try:
            with smtplib.SMTP(self.settings.smtp_host, self.settings.smtp_port, timeout=10) as s:
                s.starttls()
                if self.settings.smtp_user:
                    s.login(self.settings.smtp_user, self.settings.smtp_password)
                s.send_message(msg)
        except Exception as exc:
            logger.warning("SMTP send failed (recorded in dev inbox): %s", exc)
