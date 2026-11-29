from __future__ import annotations

from app.errors import AppError
from app.hiring.schemas import ConsentRecord


def ensure_consent_active(consent: ConsentRecord | None) -> None:
    """Enforce rule: no hiring media may be processed without active consent."""
    if consent is None or not consent.recorded:
        raise AppError(
            code="consent_required",
            message="Candidate consent must be recorded before processing hiring media.",
            hint="Record recorded-notice or signed-form consent for this candidate first.",
            status_code=403,
        )
    if consent.withdrawn_at is not None:
        raise AppError(
            code="consent_required",
            message="Candidate consent was withdrawn; processing is blocked.",
            hint="Re-record valid candidate consent before adding new stages.",
            status_code=403,
        )
