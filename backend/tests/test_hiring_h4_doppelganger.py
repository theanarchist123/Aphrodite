import io
import time

import torch
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.detectors.faces import FaceExtraction
from app.main import create_app
from app.settings import Settings


class SharedFaceEmbedder:
    def eval(self):
        return self

    def to(self, _device):
        return self

    def __call__(self, batch: torch.Tensor) -> torch.Tensor:
        outs = []
        for _ in batch:
            outs.append(torch.tensor([1.0, 0.0, 0.0, 0.0], dtype=torch.float32))
        return torch.stack(outs)


def _portrait_bytes() -> bytes:
    img = Image.new("RGB", (260, 260), color=(225, 160, 120))
    d = ImageDraw.Draw(img)
    d.ellipse((55, 40, 205, 220), outline=(40, 20, 15), width=4)
    d.ellipse((90, 95, 118, 120), fill=(40, 20, 15))
    d.ellipse((142, 95, 170, 120), fill=(40, 20, 15))
    d.line((130, 125, 130, 155), fill=(40, 20, 15), width=3)
    d.arc((100, 155, 160, 185), 10, 170, fill=(40, 20, 15), width=3)
    for y in range(60, 200, 18):
        d.line((75, y, 185, y), fill=(180, 120, 90), width=1)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _wait_scan(client: TestClient, scan_id: str, timeout: float = 25.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        r = client.get(f"/analyze/{scan_id}")
        if r.status_code == 200 and r.json().get("status") == "complete":
            return
        if r.status_code == 200 and r.json().get("status") == "failed":
            raise AssertionError(f"Scan failed: {r.json()}")
        time.sleep(0.08)
    raise AssertionError("Timed out")


def test_cross_candidate_doppelganger_alert_and_dismiss(tmp_path, monkeypatch):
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
        client.app.state.registry.face_embedder = SharedFaceEmbedder()
        portrait = _portrait_bytes()

        c1 = client.post(
            "/candidates",
            json={"display_name": "R. Patel", "role": "Staff Engineer"},
        ).json()["id"]
        client.post(f"/candidates/{c1}/consent", json={"method": "recorded_notice"})
        s1 = client.post(
            f"/candidates/{c1}/stages",
            files={"file": ("p1.png", portrait, "image/png")},
            data={"kind": "photo", "label": "Application Photo"},
        )
        assert s1.status_code == 202
        _wait_scan(client, s1.json()["scan_id"])

        c2 = client.post(
            "/candidates",
            json={"display_name": "Devon K.", "role": "Staff Security Engineer"},
        ).json()["id"]
        client.post(f"/candidates/{c2}/consent", json={"method": "recorded_notice"})
        s2 = client.post(
            f"/candidates/{c2}/stages",
            files={"file": ("p2.png", portrait, "image/png")},
            data={"kind": "photo", "label": "Application Photo"},
        )
        assert s2.status_code == 202
        _wait_scan(client, s2.json()["scan_id"])

        alerts_res = client.get("/alerts").json()
        assert len(alerts_res["alerts"]) == 1
        alert = alerts_res["alerts"][0]
        assert alert["status"] == "open"
        assert alert["similarity"] >= 0.82
        assert len(alerts_res["nodes"]) == 2

        case_devon = client.get(f"/candidates/{c2}").json()
        assert "LINKED" in case_devon["status"]

        # Note is mandatory
        bad_patch = client.patch(
            f"/alerts/{alert['id']}",
            json={"status": "dismissed", "note": "   "},
        )
        assert bad_patch.status_code == 400
        assert bad_patch.json()["error"]["code"] == "note_required"

        # Valid dismiss clears LINKED and writes audit trail
        ok_patch = client.patch(
            f"/alerts/{alert['id']}",
            json={"status": "dismissed", "note": "Identical twin verified live on call."},
        )
        assert ok_patch.status_code == 200
        assert ok_patch.json()["status"] == "dismissed"

        after_devon = client.get(f"/candidates/{c2}").json()
        assert "LINKED" not in after_devon["status"]
        assert any(a["action"] == "alert_dismissed" for a in after_devon["audit_log"])
