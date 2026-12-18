import asyncio
import logging
import os
import shutil
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.actions import router as actions_router
from app.api.analyze import router as analyze_router
from app.api.auth import router as auth_router
from app.api.candidates import router as hiring_router
from app.api.history import router as history_router
from app.api.ingest import router as ingest_router
from app.api.legacy import router as legacy_router
from app.api.media import router as media_router
from app.api.proof_room import router as proof_room_router
from app.api.public_passage import router as public_passage_router
from app.api.studio_ability import router as studio_ability_router
from app.api.studio_decisions import router as studio_decisions_router
from app.api.studio_doubts import router as studio_doubts_router
from app.api.studio_insights import router as studio_insights_router
from app.api.studio_roles import router as studio_roles_router
from app.db.database import Database
from app.db.postgres import Postgres
from app.db.repository import ScanRepository
from app.db.storage import Storage, forget
from app.errors import AppError, app_error_handler
from app.pipeline.events import EventBus
from app.pipeline.orchestrator import ScanWorker
from app.registry import create_registry
from app.settings import Settings, get_settings
from app.studio.rate_limit import (
    SlidingWindowLimiter,
    client_ip_from_request,
    rate_limit_response,
    resolve_bucket_limit,
)
from app.studio.retention import run_studio_retention


def create_app(custom_settings: Settings | None = None) -> FastAPI:
    settings = custom_settings or get_settings()
    logging.basicConfig(
        level=getattr(logging, settings.log_level.upper(), logging.INFO),
        format="%(asctime)s - %(levelname)s - %(message)s",
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.settings = settings
        if settings.storage_status == "ephemeral":
            logging.warning(
                "Studio storage appears ephemeral. Configure Supabase or a persistent disk "
                "to keep invitations, sessions and evidence across restarts."
            )
        app.state.registry = create_registry(settings)

        db = (
            Postgres(settings.supabase_db_url)
            if settings.cloud_storage
            else Database(settings.db_path)
        )
        conn = await db.connect()
        if isinstance(db, Postgres):
            try:
                db.files = Storage(settings, db)
                await db.files.initialize()
            except BaseException:
                await db.close()
                raise
        repo = ScanRepository(conn)
        await repo.recover_interrupted_scans()

        from app.hiring.repository import HiringRepository
        from app.studio.email import DevEmailSender, SmtpEmailSender
        from app.studio.repository import StudioRepository

        hiring_repo = HiringRepository(conn)
        studio_repo = StudioRepository(conn, settings)
        await studio_repo.migrate_legacy_rows()
        dev_sender = DevEmailSender(conn)
        email_sender = (
            SmtpEmailSender(settings, dev_sender)
            if settings.cloud_storage or settings.smtp_host.strip()
            else dev_sender
        )

        events = EventBus()
        worker = ScanWorker(
            settings=settings,
            registry=app.state.registry,
            repo=repo,
            events=events,
        )
        worker.hiring_repo = hiring_repo
        app.state.proof_uploads = {}
        app.state.proof_upload_gate = asyncio.Semaphore(1)
        worker.start()

        app.state.db = db
        app.state.repo = repo
        app.state.hiring_repo = hiring_repo
        app.state.studio_repo = studio_repo
        app.state.email_sender = email_sender
        app.state.events = events
        app.state.worker = worker

        async def retention_loop() -> None:
            while True:
                try:
                    expired = await repo.find_expired_scan_ids(settings.retain_days)
                    for sid in expired:
                        await forget(conn, settings.scans_dir / sid)
                        await repo.delete_scan(sid)
                        shutil.rmtree(settings.scans_dir / sid, ignore_errors=True)
                    expired_cands = await hiring_repo.find_expired_candidate_ids()
                    for cid in expired_cands:
                        await hiring_repo.delete_candidate_case(
                            candidate_id=cid,
                            hiring_dir=settings.hiring_dir,
                            scans_dir=settings.scans_dir,
                            actor="retention_worker",
                        )
                    await run_studio_retention(
                        conn,
                        studio_dir=settings.studio_dir,
                        scans_dir=settings.scans_dir,
                    )
                    if isinstance(db, Postgres):
                        await db.files.clean()
                except asyncio.CancelledError:
                    break
                except Exception as exc:
                    if isinstance(db, Postgres):
                        await db.rollback()
                    logging.getLogger(__name__).warning("Retention cleanup error: %s", exc)
                await asyncio.sleep(86400)

        retention_task = asyncio.create_task(retention_loop(), name="retention-loop")
        try:
            yield
        finally:
            retention_task.cancel()
            try:
                await retention_task
            except asyncio.CancelledError:
                pass
            await asyncio.gather(*app.state.proof_uploads.values(), return_exceptions=True)
            await worker.stop()
            app.state.registry.close()
            await db.close()

    async def release_transaction(request: Request):
        try:
            yield
        finally:
            db = request.app.state.db
            if isinstance(db, Postgres):
                await db.rollback()

    application = FastAPI(
        dependencies=[Depends(release_transaction)],
        title=settings.app_name,
        description="Multimodal deepfake detection, forensics, and LLM-powered intelligence API",
        version=settings.app_version,
        lifespan=lifespan,
    )

    application.add_exception_handler(AppError, app_error_handler)
    application.state.limiter = SlidingWindowLimiter()
    application.state.rate_limits = {"auth": 60, "seal": 120}

    @application.middleware("http")
    async def rate_limit_middleware(request: Request, call_next):
        hit = resolve_bucket_limit(request.url.path, application.state.rate_limits)
        if hit is not None:
            bucket, limit = hit
            retry = application.state.limiter.check(
                bucket, client_ip_from_request(request), limit=limit, window_s=60.0
            )
            if retry is not None:
                return rate_limit_response(retry, bucket)
        return await call_next(request)

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.get("/", tags=["health"])
    async def health_check(request: Request):
        registry = request.app.state.registry
        return {
            "status": "ok",
            "commit": os.getenv("RENDER_GIT_COMMIT"),
            "service": "Aphrodite Multimodal Deepfake Intelligence API",
            "version": settings.app_version,
            "models_loaded": registry.status(),
            "storage": settings.storage_status,
            "detector_backend": "onnx" if registry.compact else "native",
            "transcription_backend": settings.transcription_backend,
            "llm_providers": settings.configured_llm_providers(),
            "load_errors": registry.load_errors,
        }

    application.include_router(analyze_router)
    application.include_router(actions_router)
    application.include_router(auth_router)
    application.include_router(history_router)
    application.include_router(ingest_router)
    application.include_router(hiring_router)
    application.include_router(studio_roles_router)
    application.include_router(studio_ability_router)
    application.include_router(studio_doubts_router)
    application.include_router(studio_decisions_router)
    application.include_router(studio_insights_router)
    application.include_router(public_passage_router)
    application.include_router(proof_room_router)
    application.include_router(media_router)
    application.include_router(legacy_router)
    return application


app = create_app()
