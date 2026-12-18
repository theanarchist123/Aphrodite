# Keep Aphrodite data across Render restarts

Keep the frontend on Vercel and the API on Render. Supabase hosts PostgreSQL and a private Storage bucket. No Render disk is required. The backend still processes media locally. Use one backend process and one instance because the work queue and upload assembly are local.

## Before changing Render

Decide whether you need existing data **before redeploying**. Render can discard files on restart. Starting with an empty project creates a fresh Studio. If you have a complete backup and need to preserve it, follow the import section before sending traffic to the new version. Supabase cannot recover files already lost.

## 1. Create a Supabase project

1. Create a dedicated project near the backend region. Save the database password securely.
2. Open **Connect** and copy the [Session pooler URI](https://supabase.com/docs/guides/database/connecting-to-postgres) on port `5432`. Use the pooler username including the project reference. Replace the password placeholder with the URL-encoded password. Keep the host supplied by Supabase. Avoid transaction pooling because the app sets a session search path.
3. Copy the project URL and a [server secret key](https://supabase.com/docs/guides/api/api-keys). Use a key starting with `sb_secret_` or the legacy service role key. A publishable or anon key is insufficient.
4. The backend creates the `aphrodite` schema and the [private bucket](https://supabase.com/docs/guides/storage/buckets/fundamentals) automatically. Keep the schema out of exposed Data API schemas. Leave the bucket private with no anonymous or client read policies. If you create it manually, allow `application/octet-stream` uploads of at least 4 MiB.

## 2. Configure Render

In the **backend web service → Environment**, set these values together. Keep secrets out of Git, Vercel client variables, logs and chat.

| Variable | Value |
| --- | --- |
| `REQUIRE_SUPABASE` | `true` prevents an accidental fallback to local SQLite |
| `SUPABASE_DB_URL` | Session pooler URI with the database password |
| `SUPABASE_URL` | `https://PROJECT_REF.supabase.co` |
| `SUPABASE_SECRET_KEY` | Backend secret from the same project |
| `SUPABASE_BUCKET` | `aphrodite-private` by default |
| `SIGNING_MASTER_KEY` | Stable secret used to encrypt workspace signing keys. Keep a secure backup |
| `STUDIO_PUBLIC_URL` | Your frontend HTTPS origin, without `/api` or a trailing slash |
| `SMTP_HOST`, `SMTP_PORT` | SMTP relay supporting STARTTLS. Use port `2525` with a compatible provider on Render Free |
| `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Relay credentials and a verified sender address |

For a fresh project, generate the signing key once with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Reuse it across deployments. Changing it prevents existing workspaces from issuing signed invitations and offers.

The app keeps its existing email sign-in and session cookies. Supabase Auth setup is unnecessary. Cloud mode disables the development inbox and stops returning login tokens in API responses. Email delivery is required for sign-in. [Render Free blocks outbound ports 25, 465 and 587](https://render.com/docs/free). [Brevo documents port 2525](https://help.brevo.com/hc/en-us/articles/10905415650322-Which-SMTP-port-should-I-use-Port-587-465-or-2525). Use the SMTP credentials supplied by your relay.

For local development, leave the Supabase variables unset and `REQUIRE_SUPABASE=false` to keep using SQLite. Any partial cloud credentials cause startup to fail.

## Optional one-time import from a backup

Skip this section for a fresh start. Use a trusted, consistent offline copy of the old data directory, including `aphrodite.db`, any associated SQLite WAL files, `studio/`, `scans/` and `hiring/`. Stop writes before copying. Preserve the original backup.

1. Configure the same backend variables locally in an ignored `.env`. Use the original `SIGNING_MASTER_KEY` or the contents of the old `studio/.dev_master_key` if the backend generated it. The importer checks workspace keys before copying.
2. Keep the app offline. From `backend/` with its dependencies installed, run `python -m app.db.import_sqlite "C:\backups\aphrodite-data"` once against the empty project.
3. The importer reads SQLite in read-only mode. It copies application rows, referenced Studio files, completed scan artifacts and candidate media. It skips old sessions, sign-in links, development email and temporary comparisons. Sign in again after migration. It refuses to merge into a populated schema. Failed uploads are queued for cleanup. Verify imported records and playable media before retiring your backup.

## 3. Deploy and verify

Deploy the updated backend and frontend. The backend health endpoint `GET /` should include `"storage":"supabase"`. Check the `aphrodite` schema in the Supabase Table Editor and confirm the bucket is private. Use a synthetic document for testing.

1. Sign in through an email link. Create a role and invite a test candidate.
2. Open the invite in a private browser window. Record consent, upload sample evidence and submit.
3. Restart the backend after submission. Reload the invite and admin dashboard. Confirm the step remains submitted, the admin session is valid and evidence can be opened.
4. Check Storage and database usage as media accumulates. Cloud objects use opaque names and 4 MiB parts. Keep database and Storage backups together. File replacements and deletions queue old parts for the retention worker, which runs on startup and daily.

Completed uploads persist. An interrupted upload or in-flight scan may need to be retried. Storage does not increase Render RAM or install detection models. The private bucket protects direct object access. Legacy scan and comparison API routes still use their existing identifier-based access, so keep sensitive applicant material in the authenticated Studio workflow.

## Local verification

Set `APHRODITE_TEST_POSTGRES_URL` to a disposable PostgreSQL database only. From `backend/`, run `python -m pytest tests/test_supabase.py -q`. Tests use real PostgreSQL and simulated Storage and email. CI provisions PostgreSQL 16 for these checks.
