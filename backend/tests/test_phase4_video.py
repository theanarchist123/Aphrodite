import time

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.main import create_app
from app.pipeline.video_pipeline import extract_video_audio, sample_video_frames
from app.settings import Settings


def _make_silent_mp4(path, frames: int = 30, fps: int = 10) -> None:
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(path), fourcc, fps, (160, 120))
    for i in range(frames):
        frame = np.full((120, 160, 3), fill_value=(i * 7) % 255, dtype=np.uint8)
        writer.write(frame)
    writer.release()


def test_sample_video_frames_and_silent_audio(tmp_path):
    mp4 = tmp_path / "silent.mp4"
    _make_silent_mp4(mp4, frames=20, fps=10)

    sampled = sample_video_frames(mp4, tmp_path / "frames", max_frames=8)
    assert len(sampled) >= 2
    assert (tmp_path / "frames" / "frame_000.jpg").exists()
    assert (tmp_path / "frames" / "thumb_000.webp").exists()

    wav = extract_video_audio(mp4, tmp_path / "audio.wav")
    assert wav is None


def test_video_analyze_end_to_end_without_audio(tmp_path):
    mp4 = tmp_path / "clip.mp4"
    _make_silent_mp4(mp4, frames=20, fps=10)

    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    with TestClient(app) as client:
        resp = client.post(
            "/analyze",
            files={"file": ("clip.mp4", mp4.read_bytes(), "video/mp4")},
        )
        assert resp.status_code == 202
        scan_id = resp.json()["scan_id"]

        report = None
        for _ in range(50):
            r = client.get(f"/analyze/{scan_id}")
            body = r.json()
            if body["status"] == "complete":
                report = body
                break
            time.sleep(0.05)

        assert report is not None
        assert report["media"]["type"] == "video"
        assert len(report["face"]["frames"]) >= 2
        assert report["voice"]["status"] == "unavailable"
        assert client.get(f"/media/{scan_id}/frame/0").status_code == 200
        assert client.get(f"/media/{scan_id}/frame/0/thumb").status_code == 200
