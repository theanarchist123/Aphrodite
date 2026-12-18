"""Offline, one-time copy from an Aphrodite backup into an empty Supabase project."""

import argparse
import asyncio
import sqlite3
from contextlib import closing
from pathlib import Path

from app.db.postgres import Postgres
from app.db.storage import Storage, save_tree
from app.settings import Settings
from app.studio.security import decrypt_secret


async def copy_backup(source, db, settings):
    root = source.resolve()
    db.files.root = root
    with closing(sqlite3.connect((root / "aphrodite.db").as_uri() + "?mode=ro", uri=True)) as src:
        src.execute("BEGIN")
        if src.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("Backup contains broken foreign keys")
        for (secret,) in src.execute("SELECT signing_privkey_enc FROM workspaces"):
            decrypt_secret(secret, settings.signing_master_key)
        conn = await db._write()
        await conn.execute("SELECT pg_advisory_xact_lock(824581327)")
        tables = await conn.fetch("""
            SELECT table_name, array_agg(column_name::text) AS cols
            FROM information_schema.columns WHERE table_schema='aphrodite'
            AND table_name NOT IN ('schema_migrations','media_cleanup')
            GROUP BY table_name
        """)
        allowed = {r["table_name"]: set(r["cols"]) for r in tables}
        for name in allowed:
            if await conn.fetchval(f'SELECT 1 FROM "{name}" LIMIT 1'):
                raise ValueError("Refusing to merge into a populated Aphrodite schema")
        # SQLite creation order follows the migration files, with parents before children.
        for (name,) in src.execute(
            "SELECT name FROM sqlite_master WHERE type='table' ORDER BY rowid"
        ):
            if name in {
                "schema_migrations",
                "sqlite_sequence",
                "dev_emails",
                "sessions",
                "magic_links",
            }:
                continue
            if name not in allowed:
                raise ValueError(f"Unexpected table {name}")
            cursor = src.execute(f'SELECT * FROM "{name}"')
            cols = [d[0] for d in cursor.description]
            if not set(cols) <= allowed[name]:
                raise ValueError(f"Unknown columns in {name}")
            while batch := cursor.fetchmany(100):
                await conn.copy_records_to_table(
                    name, schema_name="aphrodite", columns=cols, records=batch
                )

        for seq, table, field, floor in (
            ("scan_number", "scans", "case_number", 1),
            ("candidate_number", "candidates", "ref", 1),
            ("case_number", "cases", "ref", 101),
        ):
            highest = await conn.fetchval(
                f"SELECT max(substring({field} from '[0-9]+$')::bigint) FROM {table}"
            )
            await conn.execute(
                "SELECT setval($1::text::regclass, $2, false)", seq, max(floor, (highest or 0) + 1)
            )

        for table, field, suffix in (
            ("id_documents", "case_id", "id/masked_id.png"),
            ("offers", "case_id", "offer/offer.pdf"),
            ("cases WHERE resume_path IS NOT NULL", "id", "resume/resume.txt"),
        ):
            for (case,) in src.execute(f"SELECT {field} FROM {table}"):
                await db.files.put(root / "studio" / "cases" / case / suffix)
        for case, eid, url in src.execute(
            "SELECT case_id,id,media_path FROM evidence WHERE media_path IS NOT NULL"
        ):
            if url.startswith(f"/api/cases/{case}/media/{eid}/"):
                await db.files.put(
                    root / "studio" / "cases" / case / "evidence" / eid / Path(url).name
                )
        for (sid,) in src.execute("SELECT id FROM scans WHERE status='complete'"):
            await save_tree(db, root / "scans" / sid)
        for (cid,) in src.execute("SELECT id FROM candidates"):
            await save_tree(db, root / "hiring" / "candidates" / cid)
        await db.commit()


async def run(source):
    settings = Settings()
    if not settings.cloud_storage:
        raise ValueError("Configure Supabase before importing")
    db = await Postgres(settings.supabase_db_url).connect()
    try:
        db.files = Storage(settings, db)
        await db.files.initialize()
        await copy_backup(source, db, settings)
        print("Import committed. Keep the backup until you verify the deployment.")
    finally:
        await db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backup", type=Path, help="Backup folder containing aphrodite.db and media")
    asyncio.run(run(parser.parse_args().backup))
