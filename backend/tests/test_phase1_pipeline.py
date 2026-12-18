import asyncio
import io
import time

from fastapi.testclient import TestClient
from PIL import Image

from app.main import create_app
from app.settings import Settings


def _make_png_bytes(width: int = 32, height: int = 32) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), color=(120, 140, 180)).save(buf, format="PNG")
    return buf.getvalue()


def test_analyze_upload_lifecycle_and_delete(tmp_path):
    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    with TestClient(app) as client:
        png = _make_png_bytes()
        resp = client.post(
            "/analyze",
            files={"file": ("sample.png", png, "image/png")},
        )
        assert resp.status_code == 202
        created = resp.json()
        scan_id = created["scan_id"]
        assert created["case_number"] == "APH-0001"
        assert created["status"] == "queued"

        # Poll until worker finishes
        report = None
        for _ in range(40):
            r = client.get(f"/analyze/{scan_id}")
            assert r.status_code == 200
            body = r.json()
            if body["status"] == "complete":
                report = body
                break
            time.sleep(0.05)

        assert report is not None
        assert report["schema_version"] == 1
        assert report["media"]["type"] == "image"
        assert report["media"]["filename"] == "sample.png"
        assert len(report["media"]["sha256"]) == 64
        assert report["fusion"]["score"] >= 0

        # Media artifacts exist
        assert client.get(f"/media/{scan_id}/original").status_code == 200
        assert client.get(f"/media/{scan_id}/thumb").status_code == 200

        # Delete scan
        del_resp = client.delete(f"/analyze/{scan_id}")
        assert del_resp.status_code == 200
        assert client.get(f"/analyze/{scan_id}").status_code == 404


def test_unsupported_type_returns_structured_error(tmp_path):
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
            files={"file": ("notes.txt", b"hello plain text", "text/plain")},
        )
        assert resp.status_code == 415
        body = resp.json()
        assert body["error"]["code"] == "unsupported_type"
        assert "hint" in body["error"]


def test_events_replay_interrupted_scan_failure_after_restart(tmp_path):
    from app.db.database import Database
    from app.db.repository import ScanRepository, utc_now_iso
    from app.schemas import MediaInfo

    db_path = tmp_path / "aphrodite.db"

    async def seed_interrupted_scan():
        db = Database(db_path)
        conn = await db.connect()
        repo = ScanRepository(conn)
        await repo.create_scan(
            scan_id="01TESTINTERRUPTED",
            case_number="APH-0001",
            created_at=utc_now_iso(),
            media=MediaInfo(
                type="video",
                filename="interrupted.mp4",
                mime="video/mp4",
                size_bytes=123,
                sha256="a" * 64,
            ),
        )
        await repo.update_stage("01TESTINTERRUPTED", "running", "detect")
        await db.close()

    asyncio.run(seed_interrupted_scan())

    settings = Settings(
        _env_file=None,
        load_models_on_startup=False,
        yaml_config={
            "scans_dir": str(tmp_path / "scans"),
            "test_data_dir": str(tmp_path / "test_data"),
            "db_path": str(db_path),
        },
    )

    with TestClient(create_app(settings)) as client:
        response = client.get("/analyze/01TESTINTERRUPTED/events")

    assert response.status_code == 200
    assert "event: failed" in response.text
    assert '"message":"Scan failed: server restarted"' in response.text


async def test_startup_recovery_marks_running_as_failed(tmp_path):
    from app.db.database import Database
    from app.db.repository import ScanRepository, utc_now_iso
    from app.schemas import MediaInfo

    db = Database(tmp_path / "recover.db")
    conn = await db.connect()
    repo = ScanRepository(conn)
    await repo.create_scan(
        scan_id="01TESTRECOVER",
        case_number="APH-0099",
        created_at=utc_now_iso(),
        media=MediaInfo(
            type="image",
            filename="crashed.png",
            mime="image/png",
            size_bytes=123,
            sha256="a" * 64,
        ),
    )
    await repo.update_stage("01TESTRECOVER", "running", "detect")
    await db.close()

    # Reboot DB + repo recovery
    db2 = Database(tmp_path / "recover.db")
    conn2 = await db2.connect()
    repo2 = ScanRepository(conn2)
    recovered = await repo2.recover_interrupted_scans()
    assert recovered == 1
    row = await repo2.get_scan("01TESTRECOVER")
    assert row is not None
    assert row.status == "failed"
    assert row.error == "server restarted"
    await db2.close()
    await asyncio.sleep(0)
