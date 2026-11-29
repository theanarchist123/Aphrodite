import io
import time

import numpy as np
import soundfile as sf
from fastapi.testclient import TestClient

from app.main import create_app
from app.settings import Settings


class TwoToneVoiceEmbedder:
    """Separates two distinct sine frequencies (low vs high pitch) cleanly."""

    def encode_batch(self, wavs):
        import torch

        out = []
        for w in wavs:
            arr = w.detach().cpu().numpy()
            # Estimate zero-crossing rate as proxy for frequency
            zcr = float(np.mean(np.abs(np.diff(np.signbit(arr)))))
            if zcr < 0.06:
                out.append(torch.tensor([[1.0, 0.0, 0.0, 0.0]], dtype=torch.float32))
            else:
                out.append(torch.tensor([[0.0, 1.0, 0.0, 0.0]], dtype=torch.float32))
        return torch.cat(out, dim=0).unsqueeze(1)


def _two_speaker_wav() -> bytes:
    sr = 16000
    t1 = np.linspace(0, 12.0, int(sr * 12.0), endpoint=False)
    t2 = np.linspace(0, 12.0, int(sr * 12.0), endpoint=False)
    # Cluster low pitch ~200Hz vs high pitch ~900Hz
    spk_low = 0.25 * np.sin(2 * np.pi * 200.0 * t1)
    spk_high = 0.25 * np.sin(2 * np.pi * 900.0 * t2)
    wave = np.concatenate([spk_low, spk_high]).astype(np.float32)
    buf = io.BytesIO()
    sf.write(buf, wave, sr, format="WAV")
    return buf.getvalue()


def _wait_scan(client: TestClient, scan_id: str, timeout: float = 35.0) -> None:
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        r = client.get(f"/analyze/{scan_id}")
        if r.status_code == 200:
            last = r.json()
            if last.get("status") == "complete":
                return
            if last.get("status") == "failed":
                raise AssertionError(f"Scan failed: {last}")
        time.sleep(0.1)
    raise AssertionError(f"Timed out: last={last}")


def test_speaker_override_and_referee_and_id_masking(tmp_path):
    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    with TestClient(app) as client:
        client.app.state.registry.voice_embedder = TwoToneVoiceEmbedder()

        cid = client.post(
            "/candidates",
            json={"display_name": "Elena Park", "role": "Staff SRE"},
        ).json()["id"]
        client.post(f"/candidates/{cid}/consent", json={"method": "recorded_notice"})

        wav_bytes = _two_speaker_wav()
        s1 = client.post(
            f"/candidates/{cid}/stages",
            files={"file": ("r1.wav", wav_bytes, "audio/wav")},
            data={"kind": "interview", "label": "Round 1 Screen"},
        )
        assert s1.status_code == 202
        _wait_scan(client, s1.json()["scan_id"])

        # Swap speaker cluster on Stage 1
        sw = client.patch(
            f"/candidates/{cid}/stages/{s1.json()['stage_id']}/speaker",
            json={"candidate_cluster": 1},
        )
        assert sw.status_code == 200
        st1 = sw.json()["stages"][0]
        assert len(st1["speaker_turns"]) >= 2

        # Add Referee stage & toggle official-number verification
        s_ref = client.post(
            f"/candidates/{cid}/stages",
            files={"file": ("ref.wav", wav_bytes, "audio/wav")},
            data={
                "kind": "reference",
                "label": "Manager Ref",
                "referee_name": "Dr. Nair",
                "referee_company": "Northstar",
            },
        )
        assert s_ref.status_code == 202
        _wait_scan(client, s_ref.json()["scan_id"])

        ver = client.patch(
            f"/candidates/{cid}/stages/{s_ref.json()['stage_id']}/referee-verify",
            json={"verified": True},
        )
        assert ver.status_code == 200
        ref_stage = next(s for s in ver.json()["stages"] if s["kind"] == "reference")
        assert ref_stage["referee_verified"] is True

        # Add ID Document stage with long number -> stored masked to last 4 digits only
        from PIL import Image

        img_buf = io.BytesIO()
        Image.new("RGB", (200, 200), (180, 180, 180)).save(img_buf, format="PNG")
        s_id = client.post(
            f"/candidates/{cid}/stages",
            files={"file": ("id.png", img_buf.getvalue(), "image/png")},
            data={"kind": "id_document", "label": "Passport", "id_last4": "1234568429"},
        )
        assert s_id.status_code == 202
        _wait_scan(client, s_id.json()["scan_id"])

        case_final = client.get(f"/candidates/{cid}").json()
        id_stage = next(s for s in case_final["stages"] if s["kind"] == "id_document")
        assert id_stage["id_last4"] == "8429"
        assert "1234568429" not in str(case_final)
