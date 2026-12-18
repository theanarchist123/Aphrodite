from fastapi.testclient import TestClient

from app.main import create_app
from app.settings import Settings


def test_magic_link_auth_rbac_and_legacy_migration(tmp_path):
    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    with TestClient(app) as client:
        # Unauthenticated requests blocked with 401
        assert client.get("/me").status_code == 401
        assert client.get("/studio/today").status_code == 401
        assert client.patch("/workspace", json={"name": "Nope"}).status_code == 401

        # Request magic link -> saved to dev inbox -> verify -> session cookie set
        ml = client.post(
            "/auth/magic-link",
            json={
                "email": "priya@northwind.dev",
                "name": "Priya Nair",
                "workspace_name": "Northwind",
            },
        )
        assert ml.status_code == 200
        tok = ml.json()["dev_token"]
        assert tok

        inbox = client.get("/dev/inbox").json()
        assert len(inbox) >= 1
        assert inbox[0]["to_email"] == "priya@northwind.dev"

        ver = client.post("/auth/verify", json={"token": tok})
        assert ver.status_code == 200
        body = ver.json()
        assert body["role"] == "owner"
        assert body["workspace"]["name"] == "Northwind"

        # Token reuse blocked
        reuse = client.post("/auth/verify", json={"token": tok})
        assert reuse.status_code == 401
        assert reuse.json()["error"]["code"] == "link_used"
        unknown = client.post("/auth/verify", json={"token": "unknown"})
        assert unknown.json()["error"]["code"] == "invalid_token"

        # Owner can add an interviewer member
        add_m = client.post(
            "/workspace/members",
            json={"email": "dev@northwind.dev", "name": "Dev Patel", "role": "interviewer"},
        )
        assert add_m.status_code == 200
        assert add_m.json()["role"] == "interviewer"

        # Sign out clears access
        so = client.post("/auth/signout")
        assert so.status_code == 200
        assert client.get("/me").status_code == 401

        # Sign in as interviewer dev@northwind.dev in the same live app
        ml2 = client.post("/auth/magic-link", json={"email": "dev@northwind.dev"})
        tok2 = ml2.json()["dev_token"]
        ver2 = client.post("/auth/verify", json={"token": tok2})
        assert ver2.status_code == 200
        assert ver2.json()["role"] == "interviewer"

        # Allowed to see /studio/today and /workspace
        assert client.get("/studio/today").status_code == 200
        assert client.get("/workspace").status_code == 200

        # Forbidden from owner-only mutations (403)
        forb = client.patch("/workspace", json={"name": "Hijacked"})
        assert forb.status_code == 403
        assert forb.json()["error"]["code"] == "forbidden"

        forb_mem = client.post(
            "/workspace/members",
            json={"email": "x@northwind.dev", "name": "X", "role": "owner"},
        )
        assert forb_mem.status_code == 403
