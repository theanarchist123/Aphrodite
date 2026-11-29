import io

import numpy as np
import torch
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.hiring.embeddings import extract_face_embedding, l2_normalize
from app.hiring.matching import classify_band, compare_modality_vectors, cosine_similarity
from app.main import create_app
from app.settings import Settings


class DummyFaceEmbedder:
    def __call__(self, batch: torch.Tensor) -> torch.Tensor:
        # Deterministic embedding based on image mean channel values
        means = batch.mean(dim=(2, 3))
        pad = torch.zeros((batch.shape[0], 509), dtype=torch.float32)
        return torch.cat([means, pad], dim=1)


def _draw_synthetic_face(size: tuple[int, int] = (240, 240)) -> Image.Image:
    img = Image.new("RGB", size, color=(200, 175, 160))
    d = ImageDraw.Draw(img)
    d.ellipse((55, 45, 185, 195), fill=(225, 195, 175), outline=(60, 40, 30), width=3)
    d.ellipse((80, 90, 105, 110), fill=(30, 30, 30))
    d.ellipse((135, 90, 160, 110), fill=(30, 30, 30))
    d.line((120, 110, 120, 140), fill=(90, 60, 50), width=3)
    d.arc((95, 145, 145, 170), 0, 180, fill=(150, 60, 60), width=3)
    return img


def test_matching_rules_low_quality_never_mismatch():
    v1 = l2_normalize(np.array([1.0, 0.0, 0.0], dtype=np.float32))
    v2 = l2_normalize(np.array([0.0, 1.0, 0.0], dtype=np.float32))
    assert cosine_similarity(v1, v1) > 0.999
    assert cosine_similarity(v1, v2) < 0.001

    band_low_q, _ = classify_band(
        0.10,
        quality_a="low_quality",
        quality_b="good",
        match_threshold=0.75,
        mismatch_threshold=0.55,
    )
    assert band_low_q == "review"

    band_good_mismatch, _ = classify_band(
        0.20, quality_a="good", quality_b="good", match_threshold=0.75, mismatch_threshold=0.55
    )
    assert band_good_mismatch == "mismatch"

    band_match, _ = classify_band(
        0.88, quality_a="good", quality_b="good", match_threshold=0.75, mismatch_threshold=0.55
    )
    assert band_match == "match"


def test_face_embedding_quality_filters_blurry_and_small_frames():
    blurry = Image.new("RGB", (240, 240), color=(140, 140, 140))
    res = extract_face_embedding(
        [blurry],
        embedder=DummyFaceEmbedder(),
        device=torch.device("cpu"),
        landmarker=None,
        min_face_width_px=80,
        min_blur_variance=40.0,
    )
    assert res.vector is None
    assert res.quality.status in ("low_quality", "unavailable")


def test_compare_endpoint_returns_no_raw_vectors(tmp_path):
    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    img = _draw_synthetic_face()
    buf_a = io.BytesIO()
    buf_b = io.BytesIO()
    img.save(buf_a, format="PNG")
    img.save(buf_b, format="PNG")

    with TestClient(app) as client:
        # Inject lightweight dummy embedder so endpoint runs fast offline
        client.app.state.registry.face_embedder = DummyFaceEmbedder()
        resp = client.post(
            "/hiring/compare",
            files={
                "file_a": ("round1.png", buf_a.getvalue(), "image/png"),
                "file_b": ("round2.png", buf_b.getvalue(), "image/png"),
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert "compare_id" in body
        assert "vector" not in str(body).lower()
        assert body["overall_band"] in ("match", "review", "unavailable")
        assert len(body["side_a"]["best_frames"]) == 1
        assert len(body["side_b"]["best_frames"]) == 1
        frame_url = body["side_a"]["best_frames"][0].removeprefix("/api")
        assert client.get(frame_url).status_code == 200
        unavailable = compare_modality_vectors(
            None, None, "unavailable", "unavailable", 0.75, 0.55
        )
        assert unavailable is None
