from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage
from typing import Protocol
from urllib.parse import urlsplit

import aiosqlite
from ulid import ULID

from app.db.repository import utc_now_iso
from app.errors import AppError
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
        if self.settings.cloud_storage and not self.settings.smtp_host.strip():
            raise AppError(
                code="email_unconfigured",
                message="Email is not configured.",
                hint="Check SMTP and STUDIO_PUBLIC_URL.",
                status_code=503,
            )
        if not self.settings.cloud_storage:
            await self.fallback_dev.send(
                to_email=to_email, subject=subject, body_text=body_text, link_url=link_url
            )
        if not self.settings.smtp_host.strip():
            return
        if link_url and link_url.startswith("/"):
            origin = urlsplit(self.settings.studio_public_url.strip())
            if (
                origin.scheme != "https"
                or not origin.hostname
                or origin.username is not None
                or origin.path.rstrip("/")
                or origin.query
                or origin.fragment
            ):
                raise AppError(
                    code="email_unconfigured",
                    message="The public Studio URL is missing or invalid.",
                    hint="Set STUDIO_PUBLIC_URL to the frontend HTTPS origin in Render.",
                    status_code=503,
                )
            link_url = f"{origin.scheme}://{origin.netloc}{link_url}"
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = self.settings.smtp_from
        msg["To"] = to_email
        msg.set_content(f"{body_text}\n\n{link_url or ''}".strip())
        await asyncio.to_thread(self._deliver, msg)

    def _deliver(self, msg):
        try:
            with smtplib.SMTP(self.settings.smtp_host, self.settings.smtp_port, timeout=10) as s:
                s.starttls(context=ssl.create_default_context())
                if self.settings.smtp_user:
                    s.login(self.settings.smtp_user, self.settings.smtp_password)
                s.send_message(msg)
        except Exception as exc:
            if self.settings.cloud_storage:
                raise AppError(
                    code="email_failed",
                    message="Email delivery failed.",
                    hint="Check the backend SMTP settings.",
                    status_code=503,
                ) from exc
            logger.warning("SMTP send failed (recorded in dev inbox): %s", exc)
