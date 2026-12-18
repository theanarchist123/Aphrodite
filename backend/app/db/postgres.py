"""PostgreSQL implementation of the repository's execute/fetch/commit interface."""

import asyncio
import re
from pathlib import Path
from urllib.parse import urlsplit

import asyncpg

MIGRATIONS = Path(__file__).with_name("migrations")


def bind_sql(sql: str) -> str:
    # Keep literal question marks in quoted SQL. Values always travel as bind parameters.
    index = 0

    def marker(match):
        nonlocal index
        if match[0] != "?":
            return match[0]
        index += 1
        return f"${index}"

    return re.sub(r"""'(?:''|[^'])*'|[?]""", marker, sql)


class Result:
    def __init__(self, rows=(), rowcount=0):
        self.rows = rows
        self.rowcount = rowcount

    async def fetchone(self):
        return self.rows[0] if self.rows else None

    async def fetchall(self):
        return list(self.rows)


async def _setup(conn):
    await conn.execute("SET search_path TO aphrodite, pg_catalog")


async def make_pool(url, size):
    local = urlsplit(url).hostname in {"127.0.0.1", "localhost", "::1"}
    return await asyncpg.create_pool(
        url,
        min_size=1,
        max_size=size,
        setup=_setup,
        ssl=None if local else "require",
        statement_cache_size=0,
        command_timeout=60,
        timeout=15,
    )


class Postgres:
    """Each request owns its writes until commit. Reads outside a transaction use the pool."""

    def __init__(self, url):
        self.url = url
        self.pending = {}
        self.files = None

    @property
    def conn(self):
        return self

    async def connect(self):
        self.pool = await make_pool(self.url, 5)
        try:
            async with self.pool.acquire() as conn, conn.transaction():
                await conn.execute("SELECT pg_advisory_xact_lock(824581327)")
                await conn.execute("""
                    CREATE SCHEMA IF NOT EXISTS aphrodite;
                    REVOKE ALL ON SCHEMA aphrodite FROM PUBLIC;
                    CREATE TABLE IF NOT EXISTS schema_migrations (
                        name text PRIMARY KEY, applied_at timestamptz DEFAULT now()
                    );
                """)
                for path in sorted(MIGRATIONS.glob("*.sql")):
                    if await conn.fetchval(
                        "SELECT 1 FROM schema_migrations WHERE name=$1", path.name
                    ):
                        continue
                    sql = path.read_text(encoding="utf-8").replace(" BLOB ", " BYTEA ")
                    await conn.execute(sql)
                    await conn.execute("INSERT INTO schema_migrations(name) VALUES ($1)", path.name)
                await conn.execute("""
                    CREATE SEQUENCE IF NOT EXISTS scan_number;
                    CREATE SEQUENCE IF NOT EXISTS candidate_number;
                    CREATE SEQUENCE IF NOT EXISTS case_number START 101;
                    CREATE TABLE IF NOT EXISTS media_objects (
                        path text PRIMARY KEY, version text UNIQUE NOT NULL,
                        parts integer NOT NULL, sha256 text NOT NULL
                    );
                    CREATE TABLE IF NOT EXISTS media_cleanup (
                        version text PRIMARY KEY, parts integer NOT NULL,
                        due timestamptz DEFAULT now()
                    );
                """)
        except BaseException:
            await self.pool.close()
            raise
        return self

    async def _write(self):
        task = asyncio.current_task()
        if task not in self.pending:
            conn = await self.pool.acquire(timeout=20)
            try:
                await conn.execute("BEGIN")
            except BaseException:
                await self.pool.release(conn)
                raise
            self.pending[task] = conn
        return self.pending[task]

    async def execute(self, sql, params=()):
        sql = bind_sql(sql.strip())
        if sql.startswith("PRAGMA foreign_keys"):
            return Result()
        try:
            if sql.upper().startswith(("SELECT", "WITH")):
                conn = self.pending.get(asyncio.current_task(), self.pool)
                return Result(await conn.fetch(sql, *params))
            conn = await self._write()
            status = await conn.execute(sql, *params)
            count = status.split()[-1]
            return Result(rowcount=int(count) if count.isdecimal() else 0)
        except BaseException:
            await self.rollback()
            raise

    async def executemany(self, sql, params):
        try:
            await (await self._write()).executemany(bind_sql(sql), params)
        except BaseException:
            await self.rollback()
            raise

    async def commit(self):
        conn = self.pending.pop(asyncio.current_task(), None)
        if conn is not None:
            try:
                await conn.execute("COMMIT")
            finally:
                await self.pool.release(conn)

    async def rollback(self):
        conn = self.pending.pop(asyncio.current_task(), None)
        if conn is not None:
            try:
                await conn.execute("ROLLBACK")
            finally:
                await self.pool.release(conn)

    async def close(self):
        if self.files is not None:
            await self.files.close()
        for conn in list(self.pending.values()):
            await conn.execute("ROLLBACK")
            await self.pool.release(conn)
        self.pending.clear()
        await self.pool.close()
