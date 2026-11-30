from __future__ import annotations

import aiosqlite
from fastapi.testclient import TestClient

from app.main import create_app
from app.settings import Settings
from app.studio.templates import ROLE_TEMPLATES


def test_p6_insights_sensor_report_fairness_suppression_under_20_and_day_dial(tmp_path):
    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    with TestClient(app) as client:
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

        # 22 laptop_webcam (>= 20 visible) & 5 mobile_safari (< 20 suppressed)
        first_cid = ""
        for i in range(22):
            inv = client.post(
                f"/roles/{role_id}/invites",
                json={"candidate_name": f"Cand L{i}", "candidate_email": f"cl{i}@example.com"},
            ).json()
            if i == 0:
                first_cid = inv["case"]["id"]
            client.post(
                f"/p/{inv['passage_token']}/consent",
                json={
                    "method": "recorded_notice",
                    "device": "laptop_webcam",
                    "connection": "wifi",
                },
            )
        for i in range(5):
            inv = client.post(
                f"/roles/{role_id}/invites",
                json={"candidate_name": f"Cand M{i}", "candidate_email": f"cm{i}@example.com"},
            ).json()
            client.post(
                f"/p/{inv['passage_token']}/consent",
                json={"method": "recorded_notice", "device": "mobile_safari", "connection": "4g"},
            )

        # Schedule an interview -> appears on Today Day Dial
        client.post(
            f"/cases/{first_cid}/interviews",
            json={"step": "Round 1 Deep Dive", "scheduled_at": "2026-12-01T10:30:00Z"},
        )
        today = client.get("/studio/today").json()
        assert len(today["dial"]) >= 1

        # Seed insight_events giving voice_matcher 60% dismissal (>40% false alarm warning)
        import asyncio

        async def _seed_sensor_stats():
            async with aiosqlite.connect(settings.db_path) as aconn:
                ws_id = today["dial"][0]["id"] and (
                    await (await aconn.execute("SELECT workspace_id FROM roles LIMIT 1")).fetchone()
                )[0]
                await aconn.executemany(
                    """
                    INSERT INTO insight_events (
                        id, workspace_id, day, event, sensor, outcome, count
                    ) VALUES (?, ?, '2026-11-28', ?, 'voice_matcher', ?, ?)
                    """,
                    [
                        ("ie-r", ws_id, "doubt_raised", "open", 5),
                        ("ie-d", ws_id, "doubt_outcome", "dismissed", 3),
                        ("ie-k", ws_id, "doubt_outcome", "resolved", 2),
                    ],
                )
                await aconn.commit()

        asyncio.run(_seed_sensor_stats())

        ins = client.get("/studio/insights?days=90")
        assert ins.status_code == 200
        body = ins.json()

        # Sensor report card marks voice_matcher dismissal > 40% warning
        vc = next(s for s in body["sensor_report_card"] if s["sensor"] == "voice_matcher")
        assert vc["dismissal_rate"] == 0.6
        assert vc["false_alarm_warning"] is True

        # Fairness Lens suppresses < 20 ("mobile_safari", "4g"), keeps >= 20
        groups = body["fairness_lens"]["groups"]
        group_names = {(g["dimension"], g["group"]) for g in groups}
        assert ("device", "laptop_webcam") in group_names
        assert ("device", "mobile_safari") not in group_names
        assert ("connection", "4g") not in group_names
        assert body["fairness_lens"]["min_group_size"] == 20
        assert body["fairness_lens"]["suppressed_groups_count"] >= 2
