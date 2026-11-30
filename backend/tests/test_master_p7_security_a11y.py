from __future__ import annotations

from fastapi.testclient import TestClient
from scripts.calibrate_hiring import CalibrationPair, split_volunteer_calibration

from app.main import create_app
from app.settings import Settings
from app.studio.templates import ROLE_TEMPLATES


def test_p7_rate_limiter_workspace_isolation_rbac_and_calibration(tmp_path):
    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)
    # Tight test rate limit to verify sliding-window 429 enforcement cleanly
    app.state.rate_limits = {"auth": 8, "seal": 4}

    with TestClient(app) as client:
        # 1. Workspace A Owner creates role + case + interviewer user
        tok_a = client.post(
            "/auth/magic-link",
            json={
                "email": "alice@alpha.dev",
                "name": "Alice",
                "workspace_name": "Alpha Corp",
            },
        ).json()["dev_token"]
        assert client.post("/auth/verify", json={"token": tok_a}).status_code == 200

        be_tpl = ROLE_TEMPLATES[0]
        role_a = client.post(
            "/roles",
            json={
                "title": be_tpl["title"],
                "team": be_tpl["team"],
                "location_policy": be_tpl["location_policy"],
                "requirements": be_tpl["requirements"],
                "recipe": be_tpl["recipe"],
            },
        ).json()["id"]
        inv_a = client.post(
            f"/roles/{role_a}/invites",
            json={"candidate_name": "Candidate A", "candidate_email": "ca@example.com"},
        ).json()
        case_a = inv_a["case"]["id"]
        seal_a = inv_a["seal_code"]

        # Add an interviewer in Workspace A
        client.post(
            "/workspace/members",
            json={"email": "iv@alpha.dev", "name": "Interviewer", "role": "interviewer"},
        )
        client.post("/auth/signout")

        # 2. Interviewer signs in -> RBAC forbids creating roles, deciding, or rotating keys
        tok_iv = client.post("/auth/magic-link", json={"email": "iv@alpha.dev"}).json()[
            "dev_token"
        ]
        client.post("/auth/verify", json={"token": tok_iv})

        assert client.get("/studio/today").status_code == 200
        bad_role = client.post(
            "/roles",
            json={"title": "Unauthorized Role", "requirements": [], "recipe": {"steps": []}},
        )
        assert bad_role.status_code == 403
        assert bad_role.json()["error"]["code"] == "forbidden"

        bad_dec = client.post(
            f"/cases/{case_a}/decision",
            json={"outcome": "hire", "reason": "Trying to bypass"},
        )
        assert bad_dec.status_code == 403
        assert bad_dec.json()["error"]["code"] == "forbidden"

        assert client.post("/workspace/key/rotate").status_code == 403
        client.post("/auth/signout")

        # 3. Workspace B Owner CANNOT access Workspace A cases/roles/decisions/insights/media
        tok_b = client.post(
            "/auth/magic-link",
            json={
                "email": "bob@beta.dev",
                "name": "Bob",
                "workspace_name": "Beta Corp",
            },
        ).json()["dev_token"]
        client.post("/auth/verify", json={"token": tok_b})

        assert client.get(f"/cases/{case_a}").status_code == 404
        assert client.get(f"/roles/{role_a}/river").status_code == 404
        assert client.get(f"/cases/{case_a}/decide").status_code == 404
        assert client.get(f"/cases/{case_a}/media/id/masked_id.png").status_code == 404

        # 4. Rate limiter blocks bursts on /seal/* and /auth/* with 429 rate_limited
        for _ in range(4):
            assert client.get(f"/seal/{seal_a}").status_code == 200
        blocked_seal = client.get(f"/seal/{seal_a}")
        assert blocked_seal.status_code == 429
        assert blocked_seal.json()["error"]["code"] == "rate_limited"
        assert "retry-after" in blocked_seal.headers

        statuses = [
            client.post("/auth/magic-link", json={"email": f"u{i}@beta.dev"}).status_code
            for i in range(10)
        ]
        assert 429 in statuses

    # 5. Calibration 14/6 volunteer split script verification
    pairs = []
    for v_idx in range(20):
        grp = f"vol_{v_idx:02d}"
        pairs.append(CalibrationPair(f"{grp}_same", "face", True, grp, "good", "good", 0.88))
        pairs.append(CalibrationPair(f"{grp}_diff", "face", False, grp, "good", "good", 0.35))
    cal = split_volunteer_calibration(pairs)
    assert cal["split"] == {"train_volunteers": 14, "eval_volunteers": 6}
    assert cal["heldout_eval"]["true_match_rate"] == 1.0
    assert cal["heldout_eval"]["false_match_rate"] == 0.0
