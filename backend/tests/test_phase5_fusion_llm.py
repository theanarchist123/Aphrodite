import io
import json
import time

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from PIL import Image

from app.llm.llm_verdict import generate_forensic_verdict
from app.llm.providers import ProviderCircuitBreakers
from app.main import create_app
from app.pipeline.risk_scorer import compute_fusion, tier_for_score
from app.schemas import (
    FaceReport,
    MediaInfo,
    MetadataField,
    MetadataReport,
    ScanReport,
    TranscriptReport,
    TranscriptSegment,
    VoiceReport,
)
from app.settings import Settings


@pytest.mark.parametrize(
    ("face", "voice", "scam", "meta", "exp_min", "exp_max", "exp_tier", "exp_rule"),
    [
        (0.75, 0.72, 0.0, 0.1, 85, 100, "CRITICAL", "face_and_voice_synthetic"),
        (0.65, 0.2, 0.55, 0.1, 80, 100, "CRITICAL", "scam_with_synthetic_media"),
        (0.92, None, None, 0.0, 70, 100, "HIGH", "single_strong_signal"),
        (0.15, 0.18, 0.0, 0.19, 0, 15, "LOW", "clean"),
        (0.45, None, None, 0.35, 30, 54, "MEDIUM", None),
    ],
)
def test_risk_scorer_rules_and_renormalization(
    face, voice, scam, meta, exp_min, exp_max, exp_tier, exp_rule
):
    f_rep = FaceReport(score=face) if face is not None else None
    v_rep = VoiceReport(score=voice) if voice is not None else None
    res = compute_fusion(face=f_rep, voice=v_rep, scam_score=scam, meta_score=meta)
    assert exp_min <= res.score <= exp_max
    assert res.tier == exp_tier
    if exp_rule:
        assert exp_rule in res.rules


def test_tier_boundaries():
    assert tier_for_score(0) == "LOW"
    assert tier_for_score(29) == "LOW"
    assert tier_for_score(30) == "MEDIUM"
    assert tier_for_score(54) == "MEDIUM"
    assert tier_for_score(55) == "HIGH"
    assert tier_for_score(79) == "HIGH"
    assert tier_for_score(80) == "CRITICAL"


def _sample_draft_report() -> ScanReport:
    return ScanReport(
        scan_id="01PHASE5TEST00000000000001",
        case_number="APH-0500",
        status="running",
        created_at="2026-11-29T12:00:00Z",
        media=MediaInfo(
            type="audio",
            filename="call.wav",
            mime="audio/wav",
            size_bytes=2048,
            sha256="b" * 64,
            duration_s=6.0,
        ),
        voice=VoiceReport(status="ok", score=0.91),
        transcript=TranscriptReport(
            status="ok",
            language="en",
            segments=[
                TranscriptSegment(
                    id="seg-0",
                    start=0.0,
                    end=4.0,
                    text="Send the funds right away.",
                )
            ],
        ),
        metadata=MetadataReport(
            status="ok",
            fields=[
                MetadataField(
                    id="meta-encoder",
                    key="Encoder",
                    value="Lavf60",
                    status="anomaly",
                    reading="Re-encoded",
                )
            ],
            anomaly_count=1,
        ),
        fusion=compute_fusion(
            voice=VoiceReport(status="ok", score=0.91),
            scam_score=0.7,
            meta_score=0.35,
        ),
    )


@respx.mock
async def test_llm_fallback_chain_validates_evidence_ids_and_retries():
    draft = _sample_draft_report()
    settings = Settings(
        load_models_on_startup=False,
        groq_api_key="test-groq",
        gemini_api_key="test-gemini",
        openrouter_api_key="test-openrouter",
    )

    # Groq returns 429 rate limit
    respx.post("https://api.groq.com/openai/v1/chat/completions").mock(
        return_value=httpx.Response(429, json={"error": "rate limit"})
    )
    # Gemini returns invalid JSON first, then valid JSON with 1 unknown evidence ID
    valid_payload = json.dumps(
        {
            "summary": "Voice model shows high synthetic likelihood.",
            "claims": [
                {"text": "Payment pressure phrase observed.", "evidence": ["seg-0", "fake-999"]},
                {"text": "Hallucinated link only.", "evidence": ["nonexistent-id"]},
            ],
            "highlights": ["high synthetic likelihood"],
            "actions": [
                {"title": "Hold transfer", "detail": "Pause payment.", "urgency": "now"}
            ],
        }
    )
    bad_json_resp = httpx.Response(
        200,
        json={"candidates": [{"content": {"parts": [{"text": "{bad json"}]}}]},
    )
    respx.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    ).mock(
        side_effect=[
            bad_json_resp,
            httpx.Response(
                200,
                json={"candidates": [{"content": {"parts": [{"text": valid_payload}]}}]},
            ),
        ]
    )

    cb = ProviderCircuitBreakers()
    verdict, actions = await generate_forensic_verdict(draft, settings, breakers=cb)
    assert verdict.provider == "gemini"
    assert len(verdict.claims) == 1
    assert verdict.claims[0].evidence == ["seg-0"]
    assert actions[0].title == "Hold transfer"


async def test_llm_template_fallback_when_no_keys():
    draft = _sample_draft_report()
    settings = Settings(
        load_models_on_startup=False,
        groq_api_key="",
        gemini_api_key="",
        openrouter_api_key="",
    )
    verdict, actions = await generate_forensic_verdict(draft, settings)
    assert verdict.provider == "template"
    assert len(actions) >= 1


def test_patch_action_persists_state(tmp_path):
    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    buf = io.BytesIO()
    Image.new("RGB", (32, 32), color=(40, 50, 60)).save(buf, format="PNG")

    with TestClient(app) as client:
        resp = client.post(
            "/analyze",
            files={"file": ("act.png", buf.getvalue(), "image/png")},
        )
        scan_id = resp.json()["scan_id"]
        for _ in range(40):
            r = client.get(f"/analyze/{scan_id}").json()
            if r["status"] == "complete":
                break
            time.sleep(0.05)

        patch_resp = client.patch(f"/analyze/{scan_id}/actions/0", json={"done": True})
        assert patch_resp.status_code == 200
        assert patch_resp.json()["done"] is True

        fetched = client.get(f"/analyze/{scan_id}").json()
        assert fetched["actions"][0]["done"] is True
