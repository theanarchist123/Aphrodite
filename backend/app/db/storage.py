"""Private, versioned Supabase objects with a transactional Postgres manifest."""

import asyncio
import hashlib
import re
import tempfile
from pathlib import Path
from uuid import uuid4

import httpx

from app.db.postgres import make_pool

PART = 4 * 1024 * 1024


class Storage:
    def __init__(self, settings, db, transport=None):
        self.db = db
        self.root = settings.scans_dir.parent.resolve()
        self.bucket = settings.supabase_bucket
        if not re.fullmatch(r"[a-zA-Z0-9_-]+", self.bucket):
            raise ValueError("Invalid private bucket name")
        url = settings.supabase_url.rstrip("/")
        if not url.startswith("https://"):
            raise ValueError("SUPABASE_URL requires HTTPS")
        key = settings.supabase_secret_key
        headers = {"apikey": key}
        if not key.startswith("sb_secret_"):
            headers["Authorization"] = f"Bearer {key}"
        self.client = httpx.AsyncClient(
            base_url=url + "/storage/v1/", headers=headers, timeout=60, transport=transport
        )
        self.queue = None
        self.slots = asyncio.Semaphore(2)

    async def initialize(self):
        res = await self.client.get(f"bucket/{self.bucket}")
        if res.status_code == 404 or (
            res.status_code == 400 and "bucket not found" in res.text.lower()
        ):
            created = await self.client.post(
                "bucket", json={"id": self.bucket, "name": self.bucket, "public": False}
            )
            if created.status_code != 409:
                created.raise_for_status()
            res = await self.client.get(f"bucket/{self.bucket}")
        res.raise_for_status()
        if res.json().get("public") is not False:
            raise ValueError("Aphrodite requires a private Supabase bucket")
        # Orphan tracking must survive a rollback of the request publishing the file.
        self.queue = await make_pool(self.db.url, 1)

    async def close(self):
        await self.client.aclose()
        if self.queue is not None:
            await self.queue.close()

    def relative(self, path):
        rel = path.resolve().relative_to(self.root)
        if len(rel.parts) < 2 or rel.parts[0] not in {"scans", "studio", "hiring"}:
            raise ValueError("Invalid media path")
        if any(p.startswith(".") for p in rel.parts):
            raise ValueError("Hidden files are not media")
        return rel.as_posix()

    async def put(self, path):
        name = self.relative(path)
        version = uuid4().hex
        parts = (path.stat().st_size + PART - 1) // PART
        await self.queue.execute(
            "INSERT INTO media_cleanup VALUES ($1,$2,now()+interval '1 day')", version, parts
        )
        digest = hashlib.sha256()
        async with self.slots:
            with path.open("rb") as src:
                for i in range(parts):
                    block = src.read(PART)
                    if not block:
                        raise OSError("File changed during upload")
                    digest.update(block)
                    res = await self.client.post(
                        f"object/{self.bucket}/{version}/{i}",
                        content=block,
                        headers={"Content-Type": "application/octet-stream"},
                    )
                    res.raise_for_status()
                if src.read(1):
                    raise OSError("File changed during upload")
        conn = await self.db._write()
        await conn.execute("SELECT pg_advisory_xact_lock(hashtext($1))", name)
        await conn.execute(
            """
            WITH old AS (DELETE FROM media_objects WHERE path=$1 RETURNING version,parts)
            INSERT INTO media_cleanup(version,parts) SELECT * FROM old
        """,
            name,
        )
        await conn.execute(
            "INSERT INTO media_objects VALUES ($1,$2,$3,$4)",
            name,
            version,
            parts,
            digest.hexdigest(),
        )
        await conn.execute("DELETE FROM media_cleanup WHERE version=$1", version)

    async def get(self, path):
        name = self.relative(path)
        row = await (
            await self.db.execute("SELECT * FROM media_objects WHERE path=?", (name,))
        ).fetchone()
        if not row:
            return False
        if path.is_file():
            with path.open("rb") as src:
                if hashlib.file_digest(src, "sha256").hexdigest() == row["sha256"]:
                    return True
        path.parent.mkdir(parents=True, exist_ok=True)
        digest = hashlib.sha256()
        async with self.slots:
            with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as dst:
                tmp = Path(dst.name)
                try:
                    for i in range(row["parts"]):
                        res = await self.client.get(
                            f"object/authenticated/{self.bucket}/{row['version']}/{i}"
                        )
                        res.raise_for_status()
                        digest.update(res.content)
                        dst.write(res.content)
                    if digest.hexdigest() != row["sha256"]:
                        raise OSError("Private file failed checksum verification")
                    dst.close()
                    tmp.replace(path)
                finally:
                    dst.close()
                    tmp.unlink(missing_ok=True)
        return True

    async def forget(self, root):
        await (await self.db._write()).execute(
            """
            WITH old AS (
                DELETE FROM media_objects WHERE starts_with(path,$1) RETURNING version,parts
            ) INSERT INTO media_cleanup(version,parts) SELECT * FROM old
        """,
            self.relative(root) + "/",
        )

    async def clean(self):
        for row in await self.queue.fetch("SELECT * FROM media_cleanup WHERE due<=now()"):
            keys = [f"{row['version']}/{i}" for i in range(row["parts"])]
            for start in range(0, len(keys), 100):
                res = await self.client.request(
                    "DELETE", f"object/{self.bucket}", json={"prefixes": keys[start : start + 100]}
                )
                res.raise_for_status()
            await self.queue.execute("DELETE FROM media_cleanup WHERE version=$1", row["version"])


async def save(conn, path):
    if files := getattr(conn, "files", None):
        await files.put(path)


async def restore(conn, path):
    if files := getattr(conn, "files", None):
        return await files.get(path)
    return path.exists()


async def forget(conn, root):
    if files := getattr(conn, "files", None):
        await files.forget(root)


async def save_tree(conn, root, *, comparison=False):
    if not getattr(conn, "files", None):
        return
    for path in sorted(root.rglob("*")):
        if not path.is_file() or any(
            p.startswith((".", "_")) for p in path.relative_to(root).parts
        ):
            continue
        if comparison and (path.parent.parent != root or path.suffix not in {".webp", ".wav"}):
            continue
        await save(conn, path)
