import io
import time

import torch
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.main import create_app
from app.settings import Settings


class DeterministicFaceEmbedder:
    """Offline test embedder separating warm/cool portraits cleanly."""

    def eval(self):
        return self

    def to(self, _device):
        return self

    def __call__(self, batch: torch.Tensor) -> torch.Tensor:
        outs = []
        for item in batch:
            r_mean = float(item[0].mean())
            b_mean = float(item[2].mean())
            if r_mean >= b_mean:
                outs.append(torch.tensor([1.0, 0.0, 0.0, 0.0], dtype=torch.float32))
            else:
                outs.append(torch.tensor([0.0, 1.0, 0.0, 0.0], dtype=torch.float32))
        return torch.stack(outs)


def _portrait_bytes(rgb_bg: tuple[int, int, int], rgb_eye: tuple[int, int, int]) -> bytes:
    img = Image.new("RGB", (260, 260), color=rgb_bg)
    d = ImageDraw.Draw(img)
    d.ellipse((55, 40, 205, 220), fill=rgb_bg, outline=rgb_eye, width=4)
    d.ellipse((90, 95, 118, 120), fill=rgb_eye)
    d.ellipse((142, 95, 170, 120), fill=rgb_eye)
    d.line((130, 125, 130, 155), fill=rgb_eye, width=3)
    d.arc((100, 155, 160, 185), 10, 170, fill=rgb_eye, width=3)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _wait_scan(client: TestClient, scan_id: str, timeout: float = 25.0) -> None:
    deadline = time.time() + timeout
    last_body = None
    while time.time() < deadline:
        r = client.get(f"/analyze/{scan_id}")
        if r.status_code == 200:
            last_body = r.json()
            if last_body.get("status") == "complete":
                return
            if last_body.get("status") == "failed":
                raise AssertionError(f"Scan {scan_id} failed: {last_body}")
        time.sleep(0.1)
    raise AssertionError(f"Scan {scan_id} did not complete within {timeout}s; last={last_body}")


def test_consent_gate_blocks_without_and_with_withdrawal(tmp_path):
    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    with TestClient(app) as client:
        c = client.post(
            "/candidates",
            json={"display_name": "Maya Lin", "role": "ML Engineer"},
        )
        assert c.status_code == 201
        cid = c.json()["id"]

        img_bytes = _portrait_bytes((220, 150, 120), (30, 20, 20))
        blocked = client.post(
            f"/candidates/{cid}/stages",
            files={"file": ("photo.png", img_bytes, "image/png")},
            data={"kind": "photo", "label": "Application Photo"},
        )
        assert blocked.status_code == 403
        assert blocked.json()["error"]["code"] == "consent_required"

        # Withdraw after recording consent also blocks
        cons = client.post(
            f"/candidates/{cid}/consent",
            json={"method": "recorded_notice", "recorded_by": "recruiter"},
        )
        assert cons.status_code == 200
        assert cons.json()["consent"]["recorded"] is True

        withdrawn = client.post(
            f"/candidates/{cid}/consent",
            json={"method": "recorded_notice", "withdrawn": True},
        )
        assert withdrawn.status_code == 200
        blocked_after = client.post(
            f"/candidates/{cid}/stages",
            files={"file": ("photo.png", img_bytes, "image/png")},
            data={"kind": "photo", "label": "Application Photo"},
        )
        assert blocked_after.status_code == 403
        assert blocked_after.json()["error"]["code"] == "consent_required"


def test_candidate_case_pipeline_consistent_and_mismatch(tmp_path, monkeypatch):
    from app.detectors.faces import FaceExtraction

    monkeypatch.setattr(
        "app.hiring.embeddings._count_faces_and_frontal",
        lambda _img, _lm: (1, True),
    )
    monkeypatch.setattr(
        "app.hiring.embeddings.extract_primary_face",
        lambda img, landmarker=None: FaceExtraction(
            face_found=True,
            crop_image=img.convert("RGB"),
            face_box=(55, 40, 150, 180),
            crop_box=(30, 20, 230, 240),
        ),
    )

    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    with TestClient(app) as client:
        client.app.state.registry.face_embedder = DeterministicFaceEmbedder()

        c = client.post(
            "/candidates",
            json={"display_name": "Arjun Rao", "role": "Backend Lead"},
        ).json()
        cid = c["id"]
        client.post(
            f"/candidates/{cid}/consent",
            json={"method": "signed_form", "recorded_by": "hr-lead"},
        )

        warm = _portrait_bytes((230, 150, 110), (40, 20, 15))
        s1 = client.post(
            f"/candidates/{cid}/stages",
            files={"file": ("app.png", warm, "image/png")},
            data={"kind": "photo", "label": "Application Photo"},
        )
        assert s1.status_code == 202
        _wait_scan(client, s1.json()["scan_id"])

        # Same face portrait -> CONSISTENT / match
        s2 = client.post(
            f"/candidates/{cid}/stages",
            files={"file": ("r1.png", warm, "image/png")},
            data={"kind": "interview", "label": "Round 1 Screen"},
        )
        assert s2.status_code == 202
        _wait_scan(client, s2.json()["scan_id"])

        case_match = client.get(f"/candidates/{cid}").json()
        assert case_match["status"] == ["CONSISTENT"]
        assert case_match["links"][0]["face"]["band"] == "match"
        assert "vector" not in str(case_match).lower()

        # Different portrait -> IDENTITY_BREAK / mismatch
        cool = _portrait_bytes((90, 130, 235), (15, 25, 60))
        s3 = client.post(
            f"/candidates/{cid}/stages",
            files={"file": ("r2.png", cool, "image/png")},
            data={"kind": "interview", "label": "Round 2 Panel"},
        )
        assert s3.status_code == 202
        _wait_scan(client, s3.json()["scan_id"])

        case_break = client.get(f"/candidates/{cid}").json()
        assert "IDENTITY_BREAK" in case_break["status"]
        assert case_break["links"][1]["face"]["band"] == "mismatch"

        cmp_res = client.get(
            f"/candidates/{cid}/compare?a={s2.json()['stage_id']}&b={s3.json()['stage_id']}"
        )
        assert cmp_res.status_code == 200
        assert cmp_res.json()["overall_band"] == "mismatch"


def test_video_stage_and_detector_raw_score_and_incomplete_never_consistent(
    tmp_path, monkeypatch
):
    import cv2
    import numpy as np

    from app.detectors.faces import FaceExtraction
    from app.hiring.candidate_fusion import evaluate_candidate_case
    from app.hiring.schemas import HiringStageRecord, StageLinkComparison
    from app.schemas import DetectorScore, FaceReport

    # 1. Incomplete links (e.g. 2 stages with only unavailable links) must NOT say CONSISTENT
    st_a = HiringStageRecord(
        id="a", kind="interview", label="R1", created_at="2026-01-01T00:00:00Z"
    )
    st_b = HiringStageRecord(
        id="b", kind="interview", label="R2", created_at="2026-01-01T00:01:00Z"
    )
    statuses, headline, _, _ = evaluate_candidate_case(
        [st_a, st_b],
        [StageLinkComparison(a="a", b="b")],
        [],
    )
    assert statuses == ["NEEDS_REVIEW"]
    assert "consistent" not in headline.lower()

    # 2. Real MP4 video stage with flagged DetectorScore(raw_score=0.999)
    monkeypatch.setattr(
        "app.hiring.embeddings._count_faces_and_frontal",
        lambda _img, _lm: (1, True),
    )
    monkeypatch.setattr(
        "app.hiring.embeddings.extract_primary_face",
        lambda img, landmarker=None: FaceExtraction(
            face_found=True,
            crop_image=img.convert("RGB"),
            face_box=(55, 40, 150, 180),
            crop_box=(30, 20, 230, 240),
        ),
    )
    monkeypatch.setattr(
        "app.pipeline.orchestrator.analyze_video_frames",
        lambda *_a, **_kw: FaceReport(
            status="ok",
            score=0.999,
            detectors=[
                DetectorScore(
                    id="detector-genai",
                    name="AI-image examiner",
                    looks_for="Images made by modern AI generators",
                    raw_score=0.999,
                    threshold=0.90,
                    flagged=True,
                )
            ],
        ),
    )

    mp4_path = tmp_path / "ai_clip.mp4"
    writer = cv2.VideoWriter(
        str(mp4_path), cv2.VideoWriter_fourcc(*"mp4v"), 5.0, (260, 260)
    )
    frame_rgb = np.array(
        Image.open(io.BytesIO(_portrait_bytes((100, 120, 230), (20, 20, 40)))).convert("RGB")
    )
    frame_bgr = cv2.cvtColor(frame_rgb, cv2.COLOR_RGB2BGR)
    for _ in range(10):
        writer.write(frame_bgr)
    writer.release()

    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    with TestClient(app) as client:
        client.app.state.registry.face_embedder = DeterministicFaceEmbedder()
        cid = client.post(
            "/candidates",
            json={"display_name": "Bankai", "role": "Backend developer"},
        ).json()["id"]
        client.post(f"/candidates/{cid}/consent", json={"method": "recorded_notice"})

        s1 = client.post(
            f"/candidates/{cid}/stages",
            files={"file": ("ai_clip.mp4", mp4_path.read_bytes(), "video/mp4")},
            data={"kind": "interview", "label": "Round 2 Screen"},
        )
        assert s1.status_code == 202
        _wait_scan(client, s1.json()["scan_id"])

        case_after = client.get(f"/candidates/{cid}").json()
        st = case_after["stages"][0]
        assert st["quality"]["face"] == "good"
        assert len(st["frame_urls"]) >= 1
        assert any(d["id"] == "detector-genai" and d["flagged"] for d in st["detectors"])
        assert "NEEDS_REVIEW" in case_after["status"]
