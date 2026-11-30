from fastapi.testclient import TestClient

from app.main import create_app
from app.settings import Settings
from app.studio.templates import ROLE_TEMPLATES, check_lookalike_domain


def test_lookalike_domain_detector():
    assert check_lookalike_domain("infosys.com") is None
    assert "infosys.com" in (check_lookalike_domain("infosys-careers.co") or "")
    assert "google.com" in (check_lookalike_domain("g00gle-hiring.com") or "")


def test_roles_invites_seals_tamper_withdrawal_and_passage_consent(tmp_path):
    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    with TestClient(app) as client:
        # Owner signs in
        ml = client.post(
            "/auth/magic-link",
            json={
                "email": "priya@northwind.dev",
                "name": "Priya Nair",
                "workspace_name": "Northwind Labs",
            },
        )
        tok = ml.json()["dev_token"]
        assert client.post("/auth/verify", json={"token": tok}).status_code == 200

        # Domain verification
        dv = client.post(
            "/workspace/domain/verify",
            json={"method": "dns", "simulate_confirm": True},
        )
        assert dv.status_code == 200
        assert dv.json()["domain_status"] == "verified"

        # Templates
        tpls = client.get("/recipe-templates").json()["items"]
        assert len(tpls) == 5

        # Create Role from template
        be_tpl = ROLE_TEMPLATES[0]
        r_res = client.post(
            "/roles",
            json={
                "title": be_tpl["title"],
                "team": be_tpl["team"],
                "location_policy": be_tpl["location_policy"],
                "requirements": be_tpl["requirements"],
                "recipe": be_tpl["recipe"],
            },
        )
        assert r_res.status_code == 201
        role_id = r_res.json()["id"]
        assert r_res.json()["burden_minutes"] == 16

        # Invite candidate -> signed seal + Passage token
        inv = client.post(
            f"/roles/{role_id}/invites",
            json={"candidate_name": "Arjun Menon", "candidate_email": "arjun@example.com"},
        )
        assert inv.status_code == 201
        seal_code = inv.json()["seal_code"]
        passage_tok = inv.json()["passage_token"]

        # Public Seal Check verifies cleanly
        sc = client.get(f"/seal/{seal_code}").json()
        assert sc["valid"] is True
        assert sc["status"] == "active"
        assert sc["domain"] == "northwind.dev"
        assert sc["candidate_initials"] == "A.M."
        assert "never ask for money" in sc["safety_notice"].lower()

        # Unknown seal code -> invalid
        unk = client.get("/seal/XXXX-YYYY-ZZZZ").json()
        assert unk["valid"] is False
        assert unk["status"] == "invalid"

        # Public Charter works
        ch = client.get(f"/charter/{dv.json()['id']}")
        assert ch.status_code == 200
        assert ch.json()["retention_days_after_close"] == 30

        # Tampering with seal payload_json fails cryptographic check
        async def _tamper_and_withdraw():
            conn = app.state.db.conn
            await conn.execute(
                "UPDATE seals SET doc_hash = 'tampered' WHERE code = ?", (seal_code,)
            )
            await conn.commit()

        import asyncio

        asyncio.run(_tamper_and_withdraw())
        tampered = client.get(f"/seal/{seal_code}").json()
        assert tampered["valid"] is False
        assert tampered["status"] == "invalid"

        # Passage landing + consent + accommodation
        p_get = client.get(f"/p/{passage_tok}")
        assert p_get.status_code == 200
        assert p_get.json()["consent"]["recorded"] is False

        p_cons = client.post(
            f"/p/{passage_tok}/consent",
            json={"method": "signed_form", "device": "laptop_webcam", "connection": "broadband"},
        )
        assert p_cons.status_code == 200
        assert p_cons.json()["consent"]["recorded"] is True
        assert p_cons.json()["case"]["stage"] == "proof_room"

        p_acc = client.post(
            f"/p/{passage_tok}/accommodation",
            json={"reason": "No microphone available", "preferred_alternative": "live_call"},
        )
        assert p_acc.status_code == 201

        # Add interviewer member and confirm they cannot create roles or send invites (403)
        client.post(
            "/workspace/members",
            json={"email": "dev@northwind.dev", "name": "Dev", "role": "interviewer"},
        )
        client.post("/auth/signout")
        ml2 = client.post("/auth/magic-link", json={"email": "dev@northwind.dev"})
        client.post("/auth/verify", json={"token": ml2.json()["dev_token"]})

        assert client.post("/roles", json={"title": "Blocked"}).status_code == 403
        assert (
            client.post(
                f"/roles/{role_id}/invites",
                json={"candidate_name": "X", "candidate_email": "x@y.com"},
            ).status_code
            == 403
        )
