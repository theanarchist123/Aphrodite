from __future__ import annotations

import asyncio
import base64
import io
import time
from datetime import UTC, datetime, timedelta

import aiosqlite
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont

from app.hiring.id_masking import is_valid_verhoeff
from app.main import create_app
from app.settings import Settings
from app.studio.proof_engine import (
    check_head_turn_yaw,
    check_spoken_phrase,
    generate_presence_phrase,
    recompute_case_proof_states,
)
from app.studio.retention import run_studio_retention
from app.studio.templates import ROLE_TEMPLATES


def _make_verhoeff_12(prefix11: str) -> str:
    assert len(prefix11) == 11 and prefix11.isdigit()
    for d in "0123456789":
        cand = prefix11 + d
        if is_valid_verhoeff(cand):
            return cand
    raise RuntimeError("No valid check digit found")


def _draw_textured_face(draw: ImageDraw.ImageDraw, cx: int, cy: int) -> None:
    draw.ellipse(
        (cx - 50, cy - 60, cx + 50, cy + 60),
        fill=(210, 175, 150),
        outline=(40, 30, 25),
        width=2,
    )
    for y in range(cy - 40, cy + 45, 12):
        draw.line((cx - 35, y, cx + 35, y), fill=(120, 90, 75), width=2)
    draw.ellipse((cx - 22, cy - 16, cx - 8, cy - 4), fill=(30, 30, 30))
    draw.ellipse((cx + 8, cy - 16, cx + 22, cy - 4), fill=(30, 30, 30))
    draw.arc((cx - 16, cy + 12, cx + 16, cy + 32), 0, 180, fill=(80, 40, 40), width=2)


def _synthetic_aadhaar_bytes(uid12: str) -> bytes:
    img = Image.new("RGB", (900, 560), (246, 244, 240))
    draw = ImageDraw.Draw(img)
    try:
        font_lg = ImageFont.load_default(size=42)
        font_sm = ImageFont.load_default(size=24)
    except TypeError:
        font_lg = ImageFont.load_default()
        font_sm = ImageFont.load_default()

    draw.rectangle((16, 16, 884, 544), outline=(40, 60, 90), width=4)
    draw.rectangle((16, 16, 884, 92), fill=(230, 130, 60))
    draw.text((40, 34), "GOVERNMENT ID SAMPLE", fill=(20, 20, 20), font=font_sm)
    _draw_textured_face(draw, 130, 230)
    draw.text((240, 150), "Name: ARJUN MENON", fill=(20, 20, 20), font=font_sm)
    draw.text((240, 200), "DOB: 1995-04-12", fill=(20, 20, 20), font=font_sm)

    spaced = f"{uid12[:4]} {uid12[4:8]} {uid12[8:]}"
    draw.text((190, 410), spaced, fill=(10, 10, 10), font=font_lg)

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _synthetic_selfie_bytes() -> bytes:
    img = Image.new("RGB", (480, 480), (235, 235, 232))
    draw = ImageDraw.Draw(img)
    _draw_textured_face(draw, 240, 240)
    for y in range(60, 420, 18):
        draw.line((40, y, 440, y), fill=(95, 95, 90), width=2)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_proof_engine_and_presence_helpers():
    ok1, rec1 = check_spoken_phrase("silver cedar lantern", "Hello I say silver cedar lantern now")
    ok2, rec2 = check_spoken_phrase("silver cedar lantern", "wrong words completely")
    assert ok1 is True and rec1 == 1.0
    assert ok2 is False and rec2 == 0.0
    assert check_head_turn_yaw(["frame1", "frame2"], None) == (True, 0.2)
    assert check_head_turn_yaw([], None) == (False, 0.0)
    p1 = generate_presence_phrase()
    p2 = generate_presence_phrase()
    assert len(p1.split()) >= 3
    assert len(p2.split()) >= 3


def test_p2_aadhaar_masking_proof_room_ledger_and_retention(tmp_path):
    uid12 = _make_verhoeff_12("54321987654")
    assert is_valid_verhoeff(uid12)

    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    with TestClient(app) as client:
        # 1. Owner onboarding + role + candidate invite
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
            json={"candidate_name": "Arjun Menon", "candidate_email": "arjun@example.com"},
        )
        assert inv.status_code == 201
        inv_data = inv.json()
        case_id = inv_data["case"]["id"]
        passage_token = inv_data["passage_token"]
        seal_code = inv_data["seal_code"]

        # 2. Proof Room enforces consent before upload
        selfie_bytes = _synthetic_selfie_bytes()
        no_consent = client.post(
            f"/p/{passage_token}/room/selfie",
            files={"file": ("selfie.png", selfie_bytes, "image/png")},
            data={"kind": "selfie", "total_chunks": "1"},
        )
        assert no_consent.status_code == 403
        assert no_consent.json()["error"]["code"] == "consent_required"

        # Grant consent
        consent_res = client.post(
            f"/p/{passage_token}/consent",
            json={"method": "recorded_notice", "withdrawn": False},
        )
        assert consent_res.status_code == 200

        room = f"/p/{passage_token}/room"
        assert client.post(room + "/start").json()["started"]
        assert client.post(room + "/submit").status_code == 409

        # 3. Aadhaar in-memory masking preview: unmasked image MUST NOT touch disk/DB
        aadhaar_bytes = _synthetic_aadhaar_bytes(uid12)
        b64_card = base64.b64encode(aadhaar_bytes).decode("ascii")
        mask_res = client.post(
            f"/p/{passage_token}/id/mask",
            json={"doc_type": "aadhaar", "image_b64": b64_card},
        )
        assert mask_res.status_code == 200
        m_body = mask_res.json()
        assert m_body["preview_data_url"].startswith("data:image/png;base64,")

        # Confirm NO file on disk contains the unmasked Aadhaar bytes
        case_dir = settings.studio_dir / "cases" / case_id
        assert not case_dir.exists()

        # If OCR detected the card digits, mask_verified=True and last4 matches;
        # otherwise confirm refuses until manual boxes are drawn, and manual boxes verify cleanly.
        if m_body["mask_verified"]:
            assert m_body["last4"] == uid12[-4:]
            conf = client.post(
                f"/p/{passage_token}/id/confirm",
                json={"preview_id": m_body["preview_id"], "doc_type": "aadhaar"},
            )
            assert conf.status_code == 200
        else:
            bad_conf = client.post(
                f"/p/{passage_token}/id/confirm",
                json={"preview_id": m_body["preview_id"], "doc_type": "aadhaar"},
            )
            assert bad_conf.status_code == 400
            assert bad_conf.json()["error"]["code"] == "mask_verification_failed"

            # Re-preview and supply manual ink bar covering the number band
            m2 = client.post(
                f"/p/{passage_token}/id/mask",
                json={
                    "doc_type": "aadhaar",
                    "image_b64": b64_card,
                    "manual_boxes_norm": [[0.18, 0.70, 0.56, 0.86]],
                    "last4": uid12[-4:],
                },
            ).json()
            assert m2["mask_verified"] is True
            conf = client.post(
                f"/p/{passage_token}/id/confirm",
                json={"preview_id": m2["preview_id"], "doc_type": "aadhaar", "last4": uid12[-4:]},
            )
            assert conf.status_code == 200

        conf_data = conf.json()
        assert conf_data["last4"] == uid12[-4:]
        assert conf_data["mask_verified"] is True
        saved_id_path = settings.studio_dir / "cases" / case_id / "id" / "masked_id.png"
        assert saved_id_path.exists()
        assert saved_id_path.read_bytes() != aadhaar_bytes

        # 4. Chunked upload for Selfie (`total_chunks=2`)
        half = len(selfie_bytes) // 2
        c1 = client.post(
            f"/p/{passage_token}/room/selfie",
            files={"file": ("selfie.png", selfie_bytes[:half], "image/png")},
            data={
                "kind": "selfie",
                "upload_id": "up-selfie-1",
                "chunk_index": "0",
                "total_chunks": "2",
            },
        )
        assert c1.status_code == 201
        assert c1.json()["complete"] is False

        c2 = client.post(
            f"/p/{passage_token}/room/selfie",
            files={"file": ("selfie.png", selfie_bytes[half:], "image/png")},
            data={
                "kind": "selfie",
                "upload_id": "up-selfie-1",
                "chunk_index": "1",
                "total_chunks": "2",
            },
        )
        assert c2.status_code == 201
        assert "evidence_id" in c2.json()
        progress = client.get(f"/p/{passage_token}/journey").json()["room"]
        assert set(progress["saved"]) == {"identity_anchor", "selfie"}
        assert "presence_phrase" in progress["missing"]
        assert client.post(room + "/submit").status_code == 409

        # Presence phrase endpoint
        phrase_res = client.get(f"/p/{passage_token}/presence-phrase")
        assert phrase_res.status_code == 200
        assert len(phrase_res.json()["phrase"].split()) >= 3

        # Screening video/sample upload for ability
        scr = client.post(
            f"/p/{passage_token}/room/screening",
            files={"file": ("screening.png", selfie_bytes, "image/png")},
            data={"kind": "screening", "label": "Work Sample", "total_chunks": "1"},
        )
        assert scr.status_code == 201

        # Candidate journey endpoint
        j_res = client.get(f"/p/{passage_token}/journey")
        assert j_res.status_code == 200
        assert len(j_res.json()["evidence"]) >= 3

        # Studio Ledger endpoint & media RBAC
        ledger = client.get(f"/cases/{case_id}")
        assert ledger.status_code == 200
        l_data = ledger.json()
        assert l_data["id_document"]["last4"] == uid12[-4:]
        assert l_data["case"]["proof_state"]["ability"] == "proven"
        media_res = client.get(f"/cases/{case_id}/media/id/masked_id.png")
        assert media_res.status_code == 200

    # 5. Test Proof Engine gold seam ("resolved") + 30-day retention erasure
    async def _verify_seam_and_retention() -> None:
        ws_id = l_data["case"]["workspace_id"]
        async with aiosqlite.connect(settings.db_path) as aconn:
            aconn.row_factory = aiosqlite.Row
            # Seed insight event & resolved doubt -> presence becomes resolved (kintsugi seam)
            await aconn.execute(
                """
                INSERT INTO doubts (
                    id, case_id, type, proof, status, raised_by, evidence_ids_json,
                    allowed_challenges_json, reason, resolution_note, resolved_by,
                    created_at, resolved_at
                ) VALUES (
                    'dbt-test-1', ?, 'presence_failed', 'presence', 'RESOLVED',
                    'presence_checker', '[]', '["retry"]', 'Mic muted momentarily',
                    'Retried clearly', 'priya@northwind.dev',
                    '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'
                )
                """,
                (case_id,),
            )
            await aconn.execute(
                """
                INSERT INTO insight_events (
                    id, workspace_id, day, event, sensor, outcome, count
                ) VALUES (
                    'ins-1', ?, '2026-01-01', 'sensor_checked', 'presence_checker', 'resolved', 1
                )
                """,
                (ws_id,),
            )
            ps = await recompute_case_proof_states(aconn, case_id)
            assert ps.presence == "resolved"

            # Set delete_after to past and run retention cleanup
            past_dt = datetime.now(UTC) - timedelta(days=1)
            past_iso = past_dt.isoformat().replace("+00:00", "Z")
            await aconn.execute(
                "UPDATE cases SET delete_after = ? WHERE id = ?", (past_iso, case_id)
            )
            await aconn.commit()

            ret = await run_studio_retention(
                aconn, studio_dir=settings.studio_dir, scans_dir=settings.scans_dir
            )
            assert case_id in ret["erased_case_ids"]

            # Case row & files deleted; insight_events & verified seal persist
            c_left = await (
                await aconn.execute("SELECT COUNT(*) FROM cases WHERE id = ?", (case_id,))
            ).fetchone()
            assert c_left[0] == 0
            ev_left = await (
                await aconn.execute("SELECT COUNT(*) FROM evidence WHERE case_id = ?", (case_id,))
            ).fetchone()
            assert ev_left[0] == 0
            ins_left = await (
                await aconn.execute("SELECT COUNT(*) FROM insight_events WHERE id = 'ins-1'")
            ).fetchone()
            assert ins_left[0] == 1
            seal_row = await (
                await aconn.execute(
                    "SELECT candidate_initials FROM seals WHERE code = ?", (seal_code,)
                )
            ).fetchone()
            assert seal_row["candidate_initials"] is None

        assert not (settings.studio_dir / "cases" / case_id).exists()

    asyncio.run(_verify_seam_and_retention())

    # Seal Check STILL passes publicly even after candidate PII was erased!
    with TestClient(app) as client2:
        seal_res = client2.get(f"/seal/{seal_code}")
        assert seal_res.status_code == 200
        assert seal_res.json()["valid"] is True
        assert seal_res.json()["status"] == "active"
        assert seal_res.json()["candidate_initials"] is None


def test_p2_wrong_media_and_silent_presence_flagging(tmp_path):
    import struct
    import wave

    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    settings = Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg)
    app = create_app(settings)

    # Blank solid image (wrong ID / no-face selfie)
    blank = Image.new("RGB", (300, 200), (180, 180, 180))
    blank_buf = io.BytesIO()
    blank.save(blank_buf, format="PNG")
    blank_bytes = blank_buf.getvalue()
    blank_b64 = base64.b64encode(blank_bytes).decode("ascii")

    # 2 seconds of digital silence WAV (wrong/silent audio for spoken phrase)
    wav_buf = io.BytesIO()
    with wave.open(wav_buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        wf.writeframes(struct.pack("<" + "h" * 32000, *([0] * 32000)))
    silent_wav = wav_buf.getvalue()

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

        inv = client.post(
            f"/roles/{role_id}/invites",
            json={"candidate_name": "Test User", "candidate_email": "test@example.com"},
        ).json()
        p_tok = inv["passage_token"]
        case_id = inv["case"]["id"]
        assert (
            client.post(
                f"/p/{p_tok}/consent", json={"method": "recorded_notice", "withdrawn": False}
            ).status_code
            == 200
        )

        # 1. Non-Aadhaar & Non-PAN blank image -> flagged with clear warnings and unverified
        bad_aadhaar = client.post(
            f"/p/{p_tok}/id/mask",
            json={"doc_type": "aadhaar", "image_b64": blank_b64},
        ).json()
        assert bad_aadhaar["doc_recognized"] is False
        assert bad_aadhaar["face_detected"] is False
        assert bad_aadhaar["mask_verified"] is False
        assert len(bad_aadhaar["warnings"]) >= 2

        bad_pan = client.post(
            f"/p/{p_tok}/id/mask",
            json={"doc_type": "pan", "image_b64": blank_b64},
        ).json()
        assert bad_pan["doc_recognized"] is False
        assert bad_pan["mask_verified"] is False
        assert len(bad_pan["warnings"]) >= 1

        # 2. Wrong media types rejected with 400 wrong_media_type
        bad_selfie_audio = client.post(
            f"/p/{p_tok}/room/selfie",
            files={"file": ("voice.wav", silent_wav, "audio/wav")},
            data={"kind": "selfie", "total_chunks": "1"},
        )
        assert bad_selfie_audio.status_code == 400
        assert bad_selfie_audio.json()["error"]["code"] == "wrong_media_type"

        bad_presence_img = client.post(
            f"/p/{p_tok}/room/presence",
            files={"file": ("photo.png", blank_bytes, "image/png")},
            data={"kind": "presence_phrase", "total_chunks": "1"},
        )
        assert bad_presence_img.status_code == 400
        assert bad_presence_img.json()["error"]["code"] == "wrong_media_type"

        bad_headturn_audio = client.post(
            f"/p/{p_tok}/room/presence",
            files={"file": ("voice.wav", silent_wav, "audio/wav")},
            data={"kind": "presence_headturn", "total_chunks": "1"},
        )
        assert bad_headturn_audio.status_code == 400
        assert bad_headturn_audio.json()["error"]["code"] == "wrong_media_type"

        # 3. No-face selfie warns and does NOT turn identity proven
        noface = client.post(
            f"/p/{p_tok}/room/selfie",
            files={"file": ("blank.png", blank_bytes, "image/png")},
            data={"kind": "selfie", "total_chunks": "1"},
        )
        assert noface.status_code == 201
        nf_body = noface.json()
        assert nf_body["verified"] is False
        assert any("no face" in w.lower() for w in nf_body["warnings"])
        assert nf_body["proof_state"]["identity"] != "proven"

        # 4. Silent WAV on spoken phrase fails phrase check & raises presence_failed doubt
        silent_pres = client.post(
            f"/p/{p_tok}/room/presence",
            files={"file": ("silent.wav", silent_wav, "audio/wav")},
            data={
                "kind": "presence_phrase",
                "phrase": "Copper lanterns steady the harbour.",
                "total_chunks": "1",
            },
        )
        assert silent_pres.status_code == 201
        sp_body = silent_pres.json()
        assert sp_body["verified"] is False
        assert sp_body["quality"]["phrase_recall"] == 0.0
        assert any(d["type"] == "presence_failed" for d in sp_body["doubts"])
        assert sp_body["proof_state"]["presence"] == "in_doubt"

        ledger = client.get(f"/cases/{case_id}").json()
        assert "comparisons" in ledger


def test_candidate_progress_and_admin_session_survive_restart(tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path / "persist"))
    settings = Settings(_env_file=None, load_models_on_startup=False)
    assert settings.db_path.parent == settings.studio_dir.parent == tmp_path / "persist"
    _restart_flow(settings)


def _restart_flow(settings, mailbox=None):
    with TestClient(create_app(settings)) as client:
        tok = client.post(
            "/auth/magic-link",
            json={"email": "owner@example.com", "name": "Owner", "workspace_name": "Test"},
        ).json()["dev_token"]
        if mailbox is not None:
            assert tok is None
            assert client.get("/dev/inbox").json() == []
            tok = mailbox[0].split("token=")[1]
        login = client.post("/auth/verify", json={"token": tok})
        assert login.status_code == 200
        assert "Max-Age=604800" in login.headers["set-cookie"]
        cookie = client.cookies.get(settings.session_cookie_name)
        template = ROLE_TEMPLATES[0]
        payload = {k: template[k] for k in ("title", "team", "location_policy", "requirements")}
        block = template["recipe"]["steps"][0]["blocks"][2]
        payload["recipe"] = {"steps": [{"name": "Screen", "id": "s", "blocks": [block]}]}
        rid = client.post("/roles", json=payload).json()["id"]
        invite = client.post(
            f"/roles/{rid}/invites",
            json={"candidate_name": "Tester", "candidate_email": "candidate@example.com"},
        ).json()
        path = "/p/" + invite["passage_token"]
        assert client.get(path).status_code == 200
        assert client.get("/me").json()["user"]["email"] == "owner@example.com"
        client.cookies.clear()
        assert client.post(path + "/room/submit").status_code == 403
        assert client.post(path + "/consent", json={}).status_code == 200
        assert client.post(path + "/room/start").json()["missing"] == ["screening"]
        assert client.post(path + "/room/submit").status_code == 409
        data = _synthetic_selfie_bytes()
        parts = [data[:100], data[100:]]

        def send_part(index):
            return client.post(
                path + "/room/screening",
                files={"file": ("sample.png", parts[index], "image/png")},
                data={
                    "kind": "screening", "background": "true", "upload_id": "sample-upload",
                    "total_chunks": "2", "chunk_index": str(index),
                },
            )

        assert send_part(0).json()["received_chunks"] == 1
        assert send_part(0).json()["received_chunks"] == 1
        assert send_part(1).status_code == 202
        status_path = path + "/uploads/sample-upload"
        deadline = time.monotonic() + 45
        while (status := client.get(status_path)).status_code == 202:
            assert time.monotonic() < deadline
            time.sleep(0.1)
        assert status.status_code == 200, status.text
        assert status.json()["complete"]
        assert send_part(1).json()["evidence_id"] == status.json()["evidence_id"]
        assert client.post(path + "/room/submit").json()["submitted"]
        assert client.post(path + "/room/submit").json()["submitted"]
    if mailbox is not None:
        import shutil
        shutil.rmtree(settings.studio_dir)
    with TestClient(create_app(settings)) as client:
        assert client.get(path).status_code == 200
        result = client.get(path + "/journey").json()
        assert result["room"]["submitted"] and result["room"]["missing"] == []
        assert result["case"]["stage"] == "screen"
        assert client.get("/me").status_code == 401
        client.cookies.set(settings.session_cookie_name, cookie)
        assert client.get("/me").json()["user"]["email"] == "owner@example.com"
        detail = client.get("/cases/" + invite["case"]["id"]).json()
        assert len(detail["evidence"]) == 1
        assert len([e for e in detail["audit_log"] if e["action"] == "proof_room_submitted"]) == 1
        if mailbox is not None:
            media = detail["evidence"][0]["media_path"].removeprefix("/api")
            assert client.get(media).content == _synthetic_selfie_bytes()
