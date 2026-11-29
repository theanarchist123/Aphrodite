import io
import time

from fastapi.testclient import TestClient
from PIL import Image

from app.main import create_app
from app.settings import Settings


def _make_png(color=(100, 120, 140)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (32, 32), color=color).save(buf, format="PNG")
    return buf.getvalue()


def test_history_filtering_pagination_and_stats(tmp_path):
    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    with TestClient(app) as client:
        scan_ids = []
        for idx, name in enumerate(["alpha.png", "beta.png", "gamma.png"]):
            r = client.post(
                "/analyze",
                files={"file": (name, _make_png((idx * 40, 80, 90)), "image/png")},
            )
            assert r.status_code == 202
            scan_ids.append(r.json()["scan_id"])

        for sid in scan_ids:
            for _ in range(40):
                body = client.get(f"/analyze/{sid}").json()
                if body["status"] == "complete":
                    break
                time.sleep(0.05)

        page1 = client.get("/history?limit=2")
        assert page1.status_code == 200
        d1 = page1.json()
        assert len(d1["items"]) == 2
        assert d1["next_cursor"] is not None

        page2 = client.get(f"/history?limit=2&cursor={d1['next_cursor']}")
        assert page2.status_code == 200
        assert len(page2.json()["items"]) == 1

        search_res = client.get("/history?q=beta")
        assert search_res.status_code == 200
        assert len(search_res.json()["items"]) == 1
        assert search_res.json()["items"][0]["filename"] == "beta.png"

        stats_res = client.get("/history/stats?days=14")
        assert stats_res.status_code == 200
        st = stats_res.json()
        assert st["total_scans"] == 3
        assert len(st["daily_counts"]) == 14
