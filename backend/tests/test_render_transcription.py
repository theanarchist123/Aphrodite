import subprocess
import time
from unittest.mock import Mock

import httpx
import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient

from app.detectors.audio_detection import resolve_ffmpeg
from app.forensics import transcription
from app.main import create_app
from app.settings import Settings


@pytest.mark.parametrize("bundled", [False, True])
def test_render_video_with_audio_completes_without_whisper(tmp_path, monkeypatch, bundled):
    monkeypatch.delenv("COMPACT_DETECTOR_DIR", raising=False)
    if bundled:
        monkeypatch.setenv("COMPACT_DETECTOR_DIR", str(tmp_path))
        for model in ("visual", "voice"):
            (tmp_path / f"{model}.onnx").touch()

        def run(_, inputs):
            if "pixel_values" in inputs:
                assert inputs["pixel_values"].shape == (1, 3, 224, 224)
                return [np.array([[0.0, 2.0]])]
            assert inputs["input_values"].shape[0] == 1
            return [np.array([[2.0, 0.0]])]

        monkeypatch.setattr("app.detectors.compact._session", lambda path: Mock(run=run))
    monkeypatch.setenv("RENDER", "true")
    local = Mock(side_effect=AssertionError("unexpected Whisper load"))
    monkeypatch.setattr(transcription, "_get_whisper_model", local)
    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "test.db"),
        "model_path": {
            k: str(tmp_path / k) for k in ("audio", "image", "face_landmarker", "synthetic")
        },
    }
    settings = Settings(_env_file=None, yaml_config=cfg)
    assert settings.transcription_backend == "off"
    video = tmp_path / "sound.mp4"
    subprocess.run(
        [
            resolve_ffmpeg(),
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "color=size=160x120:rate=10:duration=2",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=2",
            "-c:v",
            "mpeg4",
            "-c:a",
            "aac",
            str(video),
        ],
        check=True,
    )
    with TestClient(create_app(settings)) as client:
        for _ in range(2):
            res = client.post(
                "/analyze", files={"file": ("v.mp4", video.read_bytes(), "video/mp4")}
            )
            assert res.status_code == 202
            sid = res.json()["scan_id"]
            for _ in range(200):
                report = client.get(f"/analyze/{sid}").json()
                if report["status"] in ("complete", "failed"):
                    break
                time.sleep(0.05)
            assert report["status"] == "complete", report
            assert "disabled" in report["transcript"]["reason"]
            if bundled:
                assert client.get("/").json()["detector_backend"] == "onnx"
                assert report["face"]["frames"][0]["score"] == 0.8808
                assert report["voice"]["score"] == 0.1192
                assert report["face"]["detectors"][0]["flagged"]
                assert report["fusion"]["tier"] in ("HIGH", "CRITICAL")
                continue
            assert report["voice"]["score"] is None
            assert report["face"]["frames"][0]["score"] is None
            assert report["verdict"]["headline"] == "Inconclusive"
            assert [c["signal"] for c in report["fusion"]["contributions"]] == ["metadata"]
    local.assert_not_called()


@pytest.mark.parametrize("status", [200, 429])
def test_remote_transcription_never_falls_back_to_whisper(
    tmp_path, monkeypatch, respx_mock, status
):
    wav = tmp_path / "audio.wav"
    sf.write(wav, np.ones(32000, dtype=np.float32) * 0.2, 16000)
    settings = Settings(_env_file=None, render=True, transcription_mode="groq", groq_api_key="test")
    local = Mock()
    monkeypatch.setattr(transcription, "_get_whisper_model", local)
    endpoint = respx_mock.post("https://api.groq.com/openai/v1/audio/transcriptions")
    endpoint.mock(
        return_value=httpx.Response(
            status,
            json={"language": "english", "segments": [{"start": 0, "end": 1, "text": " hello "}]},
        )
    )
    report = transcription.transcribe_audio_file(wav, Mock(), settings)
    assert endpoint.call_count == 1
    local.assert_not_called()
    if status == 200:
        assert report.segments[0].text == "hello"
    else:
        assert report.status == "unavailable"
