import io
import time

import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient
from PIL import Image

from app.main import create_app
from app.settings import Settings


@pytest.mark.slow
def test_real_models_end_to_end_smoke(tmp_path):
    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(load_models_on_startup=True, yaml_config=cfg)
    app = create_app(settings)

    img_buf = io.BytesIO()
    Image.new("RGB", (224, 224), color=(140, 120, 110)).save(img_buf, format="PNG")

    wav_buf = io.BytesIO()
    sr = 16000
    # Low-RMS signal keeps smoke test offline/fast while still running real Wav2Vec2 sliding window
    tone = 0.002 * np.sin(2 * np.pi * 300 * np.linspace(0, 2.0, sr * 2, dtype=np.float32))
    sf.write(wav_buf, tone, sr, format="WAV")

    with TestClient(app) as client:
        health = client.get("/").json()
        assert health["models_loaded"]["image"] is True
        assert health["models_loaded"]["audio"] is True

        r_img = client.post(
            "/analyze",
            files={"file": ("smoke.png", img_buf.getvalue(), "image/png")},
        )
        assert r_img.status_code == 202
        sid = r_img.json()["scan_id"]
        for _ in range(80):
            body = client.get(f"/analyze/{sid}").json()
            if body["status"] == "complete":
                assert 0 <= body["fusion"]["score"] <= 100
                break
            time.sleep(0.1)
        else:
            pytest.fail("Image smoke scan timed out")

        r_aud = client.post(
            "/analyze",
            files={"file": ("smoke.wav", wav_buf.getvalue(), "audio/wav")},
        )
        assert r_aud.status_code == 202
        aud_id = r_aud.json()["scan_id"]
        for _ in range(80):
            body = client.get(f"/analyze/{aud_id}").json()
            if body["status"] == "complete":
                assert body["voice"]["status"] == "ok"
                assert len(body["voice"]["windows"]) >= 1
                break
            time.sleep(0.1)
        else:
            pytest.fail("Audio smoke scan timed out")
