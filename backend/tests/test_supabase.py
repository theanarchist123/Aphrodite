import asyncio
import json
import os

import httpx
import pytest

from app.db.postgres import Postgres
from app.db.storage import PART, Storage
from app.settings import Settings
from app.studio.email import SmtpEmailSender
from tests.test_master_p2_proof_room import _restart_flow

URL = os.getenv("APHRODITE_TEST_POSTGRES_URL")
postgres = pytest.mark.skipif(not URL, reason="Requires a disposable PostgreSQL database")


def test_partial_configuration():
    with pytest.raises(ValueError, match="SUPABASE_DB_URL"):
        _ = Settings(_env_file=None, require_supabase=True).cloud_storage
    with pytest.raises(ValueError, match="SUPABASE_DB_URL"):
        _ = Settings(_env_file=None, supabase_url="https://example.invalid").cloud_storage


@pytest.mark.parametrize(
    "field", ["supabase_db_url", "supabase_url", "supabase_secret_key", "signing_master_key"]
)
def test_startup_reports_only_missing_names(field):
    values = {
        "supabase_db_url": "postgresql://example.invalid/db",
        "supabase_url": "https://example.invalid",
        "supabase_secret_key": "private-storage-key",
        "signing_master_key": "private-signing-key",
    }
    values[field] = "  "
    with pytest.raises(ValueError) as exc:
        _ = Settings(_env_file=None, **values).cloud_storage
    assert str(exc.value) == f"Missing or blank backend environment variables: {field.upper()}"


@pytest.fixture
def cloud(tmp_path, monkeypatch):
    objects = {}
    mailbox = []

    async def send(self, **message):
        mailbox.append(message["link_url"])

    def handle(req):
        assert req.headers["apikey"] == "sb_secret_test"
        path = req.url.path.split("/storage/v1/")[1]
        if path == "bucket/aphrodite-private":
            return httpx.Response(200, json={"public": False})
        key = "/".join(path.split("/")[-2:])
        if req.method == "POST":
            assert path.startswith("object/aphrodite-private/")
            objects[key] = req.content
        elif req.method == "DELETE":
            for key in json.loads(req.content)["prefixes"]:
                objects.pop(key, None)
        else:
            assert path.startswith("object/authenticated/aphrodite-private/")
            return httpx.Response(200, content=objects[key])
        return httpx.Response(200, json={})

    init = Storage.__init__
    monkeypatch.setattr(
        Storage,
        "__init__",
        lambda self, settings, db: init(self, settings, db, httpx.MockTransport(handle)),
    )
    monkeypatch.setattr(SmtpEmailSender, "send", send)
    settings = Settings(
        _env_file=None,
        load_models_on_startup=False,
        data_dir=tmp_path,
        supabase_db_url=URL or "unused",
        supabase_url="https://example.invalid",
        supabase_secret_key="sb_secret_test",
        signing_master_key="test",
        smtp_host="example.invalid",
        studio_public_url="https://example.invalid",
    )
    return settings, objects, mailbox


@postgres
def test_cloud_restart(cloud):
    settings, objects, mailbox = cloud
    _restart_flow(settings, mailbox)
    assert objects


@postgres
def test_private_parts_and_deletion(cloud):
    settings, objects, _ = cloud

    async def check():
        db = await Postgres(URL).connect()
        db.files = Storage(settings, db)
        try:
            await db.files.initialize()
            path = settings.scans_dir / "parts-test" / "original.mp4"
            path.parent.mkdir()
            data = b"x" * (PART + 7)
            path.write_bytes(data)
            await db.files.put(path)
            await db.commit()
            assert len(objects) == 2
            path.unlink()
            assert await db.files.get(path)
            assert path.read_bytes() == data
            # A failed replacement must preserve the last published version.
            path.write_bytes(b"uncommitted")
            await db.files.put(path)
            await db.rollback()
            assert await db.files.get(path)
            assert path.read_bytes() == data
            orphan = next(
                key.split("/")[0] for key, value in objects.items() if value == b"uncommitted"
            )
            await db.pool.execute("UPDATE media_cleanup SET due=now() WHERE version=$1", orphan)
            await db.files.forget(path.parent)
            await db.commit()
            await db.files.clean()
            assert not objects
            assert not await db.files.get(path)
        finally:
            await db.close()

    asyncio.run(check())


@pytest.mark.parametrize("public", [True, False])
def test_bucket_setup(tmp_path, monkeypatch, public):
    settings = Settings(
        _env_file=None,
        data_dir=tmp_path,
        supabase_url="https://example.invalid",
        supabase_secret_key="sb_secret_test",
        signing_master_key="test",
        supabase_db_url="unused",
    )
    created = False

    def handle(req):
        nonlocal created
        if req.method == "POST":
            assert json.loads(req.content)["public"] is False
            created = True
        if not created and not public:
            return httpx.Response(400, json={"message": "Bucket not found"})
        return httpx.Response(200, json={"public": public})

    async def fake_pool(url, size):
        return None

    async def check():
        monkeypatch.setattr("app.db.storage.make_pool", fake_pool)
        files = Storage(settings, Postgres("unused"), httpx.MockTransport(handle))
        try:
            if public:
                with pytest.raises(ValueError, match="private"):
                    await files.initialize()
            else:
                await files.initialize()
                assert created
        finally:
            await files.close()

    asyncio.run(check())
