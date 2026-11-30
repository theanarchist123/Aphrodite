from __future__ import annotations

import asyncio
import io
from datetime import UTC, date, datetime, timedelta

import aiosqlite
import torch
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.detectors.faces import FaceExtraction
from app.main import create_app
from app.settings import Settings
from app.studio.retention import run_studio_retention
from app.studio.templates import ROLE_TEMPLATES


class StubFaceEmbedder:
    def eval(self):
        return self

    def to(self, _device):
        return self

    def __call__(self, batch: torch.Tensor) -> torch.Tensor:
        outs = []
        for item in batch:
            if float(item[0].mean()) >= float(item[2].mean()):
                outs.append(torch.tensor([1.0, 0.0, 0.0, 0.0], dtype=torch.float32))
            else:
                outs.append(torch.tensor([0.0, 1.0, 0.0, 0.0], dtype=torch.float32))
        return torch.stack(outs)


def _portrait(rgb: tuple[int, int, int]) -> bytes:
    img = Image.new("RGB", (300, 300), rgb)
    d = ImageDraw.Draw(img)
    d.ellipse((60, 40, 240, 260), fill=rgb, outline=(30, 30, 30), width=3)
    for y in range(60, 240, 14):
        d.line((80, y, 220, y), fill=(80, 60, 50), width=2)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_p5_sealed_reveal_hire_guard_offer_capsule_day_one_and_withdraw(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "app.hiring.embeddings._count_faces_and_frontal",
        lambda _img, _lm: (1, True),
    )
    monkeypatch.setattr(
        "app.hiring.embeddings.extract_primary_face",
        lambda img, landmarker=None: FaceExtraction(
            face_found=True,
            crop_image=img.convert("RGB"),
            face_box=(60, 40, 200, 230),
            crop_box=(40, 20, 260, 270),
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
        client.app.state.registry.face_embedder = StubFaceEmbedder()

        tok = client.post(
            "/auth/magic-link",
            json={
                "email": "priya@northwind.dev",
                "name": "Priya Nair",
                "workspace_name": "Northwind Labs",
            },
        ).json()["dev_token"]
        assert client.post("/auth/verify", json={"token": tok}).status_code == 200

        be_tpl = ROLE_TEMPLATES[0]
        role_id = client.post(
            "/roles",
            json={
                "title": be_tpl["title"],
                "team": be_tpl["team"],
                "location_policy": be_tpl["location_policy"],
                "requirements": be_tpl["requirements"],
                "recipe": be_tpl["recipe"],
            },
        ).json()["id"]

        inv = client.post(
            f"/roles/{role_id}/invites",
            json={"candidate_name": "Rhea Nair", "candidate_email": "rhea@example.com"},
        ).json()
        case_id = inv["case"]["id"]
        p_tok = inv["passage_token"]

        assert (
            client.post(
                f"/p/{p_tok}/consent", json={"method": "recorded_notice", "withdrawn": False}
            ).status_code
            == 200
        )

        # Resume + Claim + Selfie Anchor + Interview + Two Sealed Ratings (spread=3)
        client.post(
            f"/cases/{case_id}/resume",
            json={"text": "Built distributed Go & PostgreSQL payment gateways at scale."},
        )
        claims = client.post(f"/cases/{case_id}/claims/extract").json()["claims"]
        client.patch(f"/claims/{claims[0]['id']}", json={"status": "approved"})

        warm = _portrait((225, 160, 120))
        client.post(
            f"/p/{p_tok}/room/selfie",
            files={"file": ("selfie.png", warm, "image/png")},
            data={"kind": "selfie", "total_chunks": "1"},
        )

        iv1 = client.post(f"/cases/{case_id}/interviews", json={"step": "Round 1"}).json()["id"]
        iv2 = client.post(f"/cases/{case_id}/interviews", json={"step": "Round 2"}).json()["id"]
        assert (
            client.post(
                f"/interviews/{iv1}/rating",
                json={"scores": {"systems": 4}, "recommendation": "strong_yes", "notes": "Great"},
            ).status_code
            == 201
        )
        assert (
            client.post(
                f"/interviews/{iv2}/rating",
                json={"scores": {"systems": 1}, "recommendation": "no", "notes": "Unclear"},
            ).status_code
            == 201
        )

        # Before reveal -> BOTH ratings MUST stay sealed
        dec_pre = client.get(f"/cases/{case_id}/decide").json()
        assert len(dec_pre["ratings"]) == 2
        assert all(r["sealed"] and r["scores"] is None for r in dec_pre["ratings"])

        # Reveal all simultaneously -> disagreements (>=2 spread) highlighted
        rev = client.post(f"/cases/{case_id}/reveal")
        assert rev.status_code == 200
        assert all(not r["sealed"] for r in rev.json()["ratings"])
        assert len(rev.json()["disagreements"]) == 1
        assert rev.json()["disagreements"][0]["spread"] == 3

        # Trigger open doubt on presence_synthetic by injecting via DB or upload mismatch
        # Test mismatch upload on screening raises doubt cleanly!
        cool = _portrait((90, 120, 230))
        client.post(
            f"/p/{p_tok}/room/screening",
            files={"file": ("scr.png", cool, "image/png")},
            data={"kind": "screening", "total_chunks": "1"},
        )
        doubts = client.get("/doubts").json()["items"]
        open_d = [d for d in doubts if d["case_id"] == case_id]
        assert len(open_d) >= 1

        # Hire blocked while proof is in_doubt!
        blocked_hire = client.post(
            f"/cases/{case_id}/decision",
            json={"outcome": "hire", "reason": "Strong candidate overall"},
        )
        assert blocked_hire.status_code == 400
        assert blocked_hire.json()["error"]["code"] == "open_doubts_block_hire"

        # Resolve the doubt -> Hire now succeeds!
        for d in open_d:
            client.post(f"/doubts/{d['id']}/resolve", json={"reason": "Checked lighting cleanly."})

        hire_ok = client.post(
            f"/cases/{case_id}/decision",
            json={"outcome": "hire", "reason": "All doubts resolved; consensus Hire."},
        )
        assert hire_ok.status_code == 201

        # Offer joining > 120 days MUST be rejected
        too_far = (date.today() + timedelta(days=150)).isoformat()
        bad_off = client.post(
            f"/cases/{case_id}/offer",
            json={
                "compensation": "INR 36 LPA",
                "joining_date": too_far,
                "body_text": "We are delighted to offer you Backend Engineer.",
            },
        )
        assert bad_off.status_code == 400
        assert bad_off.json()["error"]["code"] == "joining_date_exceeds_120_days"

        # Valid 60-day future joining date -> triggers Day One Capsule slim-down scheduling
        join_60 = (date.today() + timedelta(days=60)).isoformat()
        off_ok = client.post(
            f"/cases/{case_id}/offer",
            json={
                "compensation": "INR 36 LPA",
                "joining_date": join_60,
                "body_text": "We are delighted to offer you Backend Engineer at Northwind Labs.",
            },
        )
        assert off_ok.status_code == 201
        offer_id = off_ok.json()["id"]
        offer_seal = off_ok.json()["seal_code"]

        pdf_res = client.get(f"/cases/{case_id}/offer/pdf")
        assert pdf_res.status_code == 200
        assert pdf_res.content.startswith(b"%PDF")

        # Candidate views & accepts offer -> sets slim_due_at
        assert client.get(f"/p/{p_tok}/offer").json()["offer"]["seal"]["valid"] is True
        acc = client.post(f"/p/{p_tok}/offer/accept")
        assert acc.status_code == 200
        assert acc.json()["slim_due_at"] is not None

        # Export candidate data ZIP cleanly
        zres = client.get(f"/p/{p_tok}/data/export.zip")
        assert zres.status_code == 200
        assert zres.headers["content-type"] == "application/zip"

    # Run Day One Capsule slim-down directly in SQLite (simulate 30d post-acceptance)
    async def _run_slim():
        async with aiosqlite.connect(settings.db_path) as aconn:
            aconn.row_factory = aiosqlite.Row
            past_iso = (datetime.now(UTC) - timedelta(days=1)).isoformat().replace("+00:00", "Z")
            await aconn.execute(
                "UPDATE cases SET slim_due_at = ? WHERE id = ?", (past_iso, case_id)
            )
            await aconn.commit()
            res = await run_studio_retention(
                aconn, studio_dir=settings.studio_dir, scans_dir=settings.scans_dir
            )
            assert case_id in res["slimmed_case_ids"]
            cl_left = await (
                await aconn.execute("SELECT COUNT(*) FROM claims WHERE case_id = ?", (case_id,))
            ).fetchone()
            assert cl_left[0] == 0
            emb_left = await (
                await aconn.execute(
                    "SELECT COUNT(*) FROM case_embeddings WHERE case_id = ? AND modality = 'face'",
                    (case_id,),
                )
            ).fetchone()
            assert emb_left[0] >= 1

    asyncio.run(_run_slim())

    # Open Day One Handover Gate using surviving Day One Capsule face anchor!
    with TestClient(app) as client2:
        client2.app.state.registry.face_embedder = StubFaceEmbedder()
        tok2 = client2.post("/auth/magic-link", json={"email": "priya@northwind.dev"}).json()[
            "dev_token"
        ]
        client2.post("/auth/verify", json={"token": tok2})

        # Mismatch capture keeps gate closed
        gate_shut = client2.post(
            f"/cases/{case_id}/day-one",
            files={"file": ("wrong.png", cool, "image/png")},
        )
        assert gate_shut.status_code == 200
        assert gate_shut.json()["gate_open"] is False

        # Matching capture opens Gate & starts 30d close
        gate_open = client2.post(
            f"/cases/{case_id}/day-one",
            files={"file": ("right.png", warm, "image/png")},
        )
        assert gate_open.status_code == 200
        assert gate_open.json()["gate_open"] is True
        assert gate_open.json()["proof_state"]["handover"] == "proven"

        # Withdraw offer -> seal immediately flips to withdrawn on public Seal Check
        wd_res = client2.post(f"/offers/{offer_id}/withdraw", json={"reason": "Role cancelled"})
        assert wd_res.status_code == 200
        sc = client2.get(f"/seal/{offer_seal}").json()
        assert sc["valid"] is False
        assert sc["status"] == "withdrawn"
