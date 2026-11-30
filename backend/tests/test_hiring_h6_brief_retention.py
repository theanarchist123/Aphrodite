import asyncio
import io
import time

import torch
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.detectors.faces import FaceExtraction
from app.main import create_app
from app.settings import Settings


class ToggleFaceEmbedder:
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


def _portrait(rgb: tuple[int, int, int]) -> bytes:
    img = Image.new("RGB", (260, 260), color=rgb)
    d = ImageDraw.Draw(img)
    d.ellipse((55, 40, 205, 220), outline=(25, 20, 20), width=4)
    d.ellipse((90, 95, 118, 120), fill=(25, 20, 20))
    d.ellipse((142, 95, 170, 120), fill=(25, 20, 20))
    d.line((130, 125, 130, 155), fill=(25, 20, 20), width=3)
    d.arc((100, 155, 160, 185), 10, 170, fill=(25, 20, 20), width=3)
    for y in range(60, 200, 18):
        d.line((75, y, 185, y), fill=(180, 140, 120), width=1)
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


def test_brief_pdf_responses_decision_retention_and_observatory_stats(tmp_path, monkeypatch):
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
        client.app.state.registry.face_embedder = ToggleFaceEmbedder()

        cid = client.post(
            "/candidates",
            json={"display_name": "Samir Sen", "role": "Cloud Architect"},
        ).json()["id"]
        client.post(f"/candidates/{cid}/consent", json={"method": "signed_form"})

        s1 = client.post(
            f"/candidates/{cid}/stages",
            files={"file": ("p1.png", _portrait((230, 150, 110)), "image/png")},
            data={"kind": "photo", "label": "Application Photo"},
        )
        _wait_scan(client, s1.json()["scan_id"])

        s2 = client.post(
            f"/candidates/{cid}/stages",
            files={"file": ("p2.png", _portrait((80, 120, 230)), "image/png")},
            data={"kind": "interview", "label": "Round 1 Screen"},
        )
        _wait_scan(client, s2.json()["scan_id"])

        case_before = client.get(f"/candidates/{cid}").json()
        assert "IDENTITY_BREAK" in case_before["status"]
        assert any(p["urgency"] == "before_next_round" for p in case_before["playbook"])
        assert case_before["findings"]

        # Candidate response recorded against the first cited finding
        f_id = case_before["findings"][0]["id"]
        r_resp = client.post(
            f"/candidates/{cid}/responses",
            json={"finding_id": f_id, "text": "Used my spouse's room lighting during Round 1."},
        )
        assert r_resp.status_code == 200
        assert len(r_resp.json()["responses"]) == 1

        # PDF export renders real %PDF bytes cleanly
        pdf_res = client.get(f"/candidates/{cid}/brief.pdf")
        assert pdf_res.status_code == 200
        assert pdf_res.headers["content-type"].startswith("application/pdf")
        assert pdf_res.content.startswith(b"%PDF-")
        assert len(pdf_res.content) > 1000

        # Observatory stats
        stats = client.get("/hiring/stats")
        assert stats.status_code == 200
        st_body = stats.json()
        assert st_body["total_candidates"] == 1
        assert st_body["identity_break_count"] == 1
        assert st_body["stage_funnel"]

        # Decision sets delete_after retention window
        dec = client.patch(
            f"/candidates/{cid}/decision",
            json={"decision": "hold", "actor": "hiring-chair"},
        )
        assert dec.status_code == 200
        assert dec.json()["delete_after"] is not None

        # Delete removes recordings, embeddings, comparisons & candidate row while keeping audit_log
        stage_dir = settings.hiring_dir / "candidates" / cid
        assert stage_dir.exists()
        deleted = client.delete(f"/candidates/{cid}")
        assert deleted.status_code == 200
        assert deleted.json()["audit_preserved"] is True
        assert not stage_dir.exists()
        assert client.get(f"/candidates/{cid}").status_code == 404

        async def _check_db_after_delete():
            conn = client.app.state.db.conn
            emb_cnt = (
                await (
                    await conn.execute(
                        "SELECT COUNT(*) AS c FROM embeddings WHERE candidate_id = ?", (cid,)
                    )
                ).fetchone()
            )["c"]
            cmp_cnt = (
                await (
                    await conn.execute(
                        "SELECT COUNT(*) AS c FROM comparisons WHERE candidate_id = ?", (cid,)
                    )
                ).fetchone()
            )["c"]
            audit_rows = await (
                await conn.execute(
                    "SELECT action FROM audit_log WHERE candidate_id = ?", (cid,)
                )
            ).fetchall()
            return emb_cnt, cmp_cnt, [r["action"] for r in audit_rows]

        emb_cnt, cmp_cnt, actions = asyncio.run(_check_db_after_delete())
        assert emb_cnt == 0
        assert cmp_cnt == 0
        assert "biometrics_and_case_deleted" in actions
        assert "decision_recorded" in actions
