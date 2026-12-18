import json
import logging
from typing import Any

from pydantic import BaseModel, Field

from app.llm.prompts import collect_evidence_and_prompt
from app.llm.providers import (
    ProviderCircuitBreakers,
    call_gemini,
    call_groq,
    call_openrouter,
)
from app.llm.template import build_template_report
from app.pipeline.risk_scorer import headline_for_tier
from app.schemas import PlaybookAction, ScanReport, VerdictClaim, VerdictReport
from app.settings import Settings

logger = logging.getLogger(__name__)
_BREAKERS = ProviderCircuitBreakers()


class _LLMActionPayload(BaseModel):
    title: str
    detail: str
    urgency: str = "today"


class _LLMClaimPayload(BaseModel):
    text: str
    evidence: list[str] = Field(default_factory=list)


class _LLMResponsePayload(BaseModel):
    summary: str
    claims: list[_LLMClaimPayload] = Field(default_factory=list)
    highlights: list[str] = Field(default_factory=list)
    actions: list[_LLMActionPayload] = Field(default_factory=list)


def _strip_code_fences(raw: str) -> str:
    txt = raw.strip()
    if txt.startswith("```"):
        lines = txt.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        txt = "\n".join(lines).strip()
    return txt


def _validate_payload(
    raw_text: str,
    allowed_ids: set[str],
    provider_name: str,
    model_name: str,
    report: ScanReport,
) -> tuple[VerdictReport, list[PlaybookAction]]:
    cleaned = _strip_code_fences(raw_text)
    parsed = _LLMResponsePayload.model_validate(json.loads(cleaned))
    assert report.fusion is not None

    valid_claims: list[VerdictClaim] = []
    for cl in parsed.claims:
        kept_ids = [eid for eid in cl.evidence if eid in allowed_ids]
        if kept_ids:
            valid_claims.append(VerdictClaim(text=cl.text.strip(), evidence=kept_ids))

    actions: list[PlaybookAction] = []
    for act in parsed.actions[:6]:
        urg = act.urgency if act.urgency in ("now", "today", "this_week") else "today"
        actions.append(
            PlaybookAction(
                title=act.title.strip(),
                detail=act.detail.strip(),
                urgency=urg,  # type: ignore[arg-type]
                done=False,
            )
        )

    if not actions:
        _, actions = build_template_report(report)

    verdict = VerdictReport(
        headline=headline_for_tier(report.fusion.tier),
        summary=parsed.summary.strip(),
        claims=valid_claims,
        highlights=[h.strip() for h in parsed.highlights[:5] if h.strip()],
        provider=provider_name,
        model=model_name,
    )
    return verdict, actions


async def generate_forensic_verdict(
    report: ScanReport,
    settings: Settings,
    breakers: ProviderCircuitBreakers | None = None,
) -> tuple[VerdictReport, list[PlaybookAction]]:
    # A metadata-only scan cannot support an authenticity verdict from an LLM.
    if (
        report.media.type == "video"
        and (report.face is None or report.face.score is None)
        and (report.voice is None or report.voice.score is None)
    ):
        verdict, _ = build_template_report(report)
        verdict.headline = "Inconclusive"
        verdict.summary = (
            "Visual and voice detectors were unavailable. The risk score reflects only "
            "file metadata and cannot establish whether this video is genuine."
        )
        if report.transcript and report.transcript.status == "ok":
            verdict.summary = (
                "Visual and voice detectors were unavailable. The risk score reflects "
                "metadata and transcript checks only. Video authenticity is unknown."
            )
            if report.scam and report.scam.score > 0:
                verdict.summary += " The transcript contains possible scam language."
        return verdict, [
            PlaybookAction(
                title="Verify the original recording",
                detail="Confirm the source independently before relying on this video.",
                urgency="today",
            )
        ]

    allowed_ids, prompt = collect_evidence_and_prompt(report)
    cb = breakers or _BREAKERS

    chain: list[tuple[str, bool, Any]] = [
        ("groq", bool(settings.groq_api_key.strip()), call_groq),
        ("gemini", bool(settings.gemini_api_key.strip()), call_gemini),
        ("openrouter", bool(settings.openrouter_api_key.strip()), call_openrouter),
    ]

    for name, enabled, fn in chain:
        if not enabled:
            continue
        state = cb.state(name)
        if not state.is_available():
            logger.info("Skipping LLM provider %s (in cooldown)", name)
            continue

        # Up to 2 attempts if JSON/schema validation fails on first response
        for attempt in range(2):
            try:
                raw_text, model_name = await fn(prompt, settings)
                verdict, actions = _validate_payload(
                    raw_text, allowed_ids, name, model_name, report
                )
                state.record_success()
                return verdict, actions
            except (json.JSONDecodeError, ValueError, KeyError) as exc:
                logger.warning(
                    "LLM %s returned invalid payload (attempt %d): %s",
                    name,
                    attempt + 1,
                    exc,
                )
                if attempt == 1:
                    state.record_failure()
            except Exception as exc:
                logger.warning("LLM provider %s failed: %s", name, exc)
                state.record_failure()
                break

    return build_template_report(report)
