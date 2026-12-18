import asyncio
import logging
import time
from dataclasses import dataclass
from pathlib import Path

from PIL import Image

from app.db.repository import ScanRepository
from app.detectors.audio_detection import (
    convert_audio_to_wav16k,
    score_audio_windows,
)
from app.detectors.faces import FaceExtraction, extract_primary_face
from app.detectors.visual import full_frame_extraction, heatmap_note, score_visual
from app.forensics.exif_forensics import analyze_av_metadata, analyze_image_metadata
from app.forensics.scam_detector import detect_scam_patterns
from app.forensics.transcription import transcribe_audio_file
from app.llm.llm_verdict import generate_forensic_verdict
from app.pipeline.events import EventBus
from app.pipeline.risk_scorer import compute_fusion
from app.pipeline.video_pipeline import (
    analyze_video_frames,
    extract_video_audio,
    sample_video_frames,
)
from app.registry import ModelRegistry
from app.schemas import (
    FaceReport,
    MediaInfo,
    MetadataReport,
    ScamSummary,
    ScanReport,
    StageEvent,
    TimingsMs,
    TranscriptReport,
    VoiceReport,
)
from app.settings import Settings

logger = logging.getLogger(__name__)


@dataclass
class ScanJob:
    scan_id: str
    case_number: str
    created_at: str
    media: MediaInfo
    scan_dir: Path
    original_path: Path


class ScanWorker:
    def __init__(
        self,
        settings: Settings,
        registry: ModelRegistry,
        repo: ScanRepository,
        events: EventBus,
    ) -> None:
        self.settings = settings
        self.registry = registry
        self.repo = repo
        self.events = events
        self.queue: asyncio.Queue[ScanJob] = asyncio.Queue()
        self._tasks: list[asyncio.Task[None]] = []
        self._stopping = False

    def start(self) -> None:
        self._stopping = False
        concurrency = max(1, self.settings.scan_concurrency)
        for idx in range(concurrency):
            task = asyncio.create_task(self._loop(idx), name=f"scan-worker-{idx}")
            self._tasks.append(task)

    async def stop(self) -> None:
        self._stopping = True
        for t in self._tasks:
            t.cancel()
        for t in self._tasks:
            try:
                await t
            except asyncio.CancelledError:
                pass
        self._tasks.clear()

    def enqueue(self, job: ScanJob) -> None:
        self.events.publish(
            StageEvent(
                scan_id=job.scan_id,
                status="queued",
                stage="separate",
                message=f"Queued case {job.case_number}",
                progress=5,
            )
        )
        self.queue.put_nowait(job)

    async def _loop(self, worker_idx: int) -> None:
        logger.info("Scan worker %d started", worker_idx)
        while not self._stopping:
            try:
                job = await self.queue.get()
            except asyncio.CancelledError:
                break
            try:
                await self._run_scan(job)
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.exception("Scan %s failed: %s", job.scan_id, exc)
                if getattr(self.repo.conn, "files", None):
                    await self.repo.conn.rollback()
                await self.repo.mark_failed(job.scan_id, str(exc))
                self.events.publish(
                    StageEvent(
                        scan_id=job.scan_id,
                        status="failed",
                        stage="failed",
                        message=f"Scan failed: {exc}",
                        progress=100,
                    )
                )
            finally:
                self.queue.task_done()

    async def _emit(self, scan_id: str, stage: str, message: str, progress: int) -> None:
        logger.info("Scan %s entering %s stage (%d%%)", scan_id, stage, progress)
        await self.repo.update_stage(scan_id, "running", stage)
        self.events.publish(
            StageEvent(
                scan_id=scan_id,
                status="running",
                stage=stage,  # type: ignore[arg-type]
                message=message,
                progress=progress,
            )
        )

    async def _run_scan(self, job: ScanJob) -> None:
        t0 = time.perf_counter()

        # Stage 1: Separate
        await self._emit(
            job.scan_id,
            "separate",
            f"Normalizing {job.media.type} track ({job.media.filename})",
            18,
        )
        audio_wav_path = await asyncio.to_thread(self._prepare_audio_track, job)

        # Stage 2: Detect
        t_det = time.perf_counter()
        await self._emit(
            job.scan_id,
            "detect",
            "Scoring visual and vocal signals",
            42,
        )
        face_report, voice_report, face_extraction = await asyncio.to_thread(
            self._detect_modalities, job, audio_wav_path
        )
        detect_ms = int((time.perf_counter() - t_det) * 1000)

        # Stage 3: Examine
        await self._emit(
            job.scan_id,
            "examine",
            "Collecting heatmaps, metadata provenance, transcript, and scam signals",
            68,
        )
        t_tr = time.perf_counter()
        (
            face_report,
            metadata_report,
            meta_score,
            transcript_report,
            scam_summary,
        ) = await asyncio.to_thread(
            self._examine_forensics, job, face_report, face_extraction, audio_wav_path
        )
        transcribe_ms = int((time.perf_counter() - t_tr) * 1000)

        # Stage 4: Fuse
        await self._emit(
            job.scan_id,
            "fuse",
            "Combining multi-modal signals into deterministic risk tier",
            86,
        )
        scam_input = (
            scam_summary.score
            if (transcript_report.status == "ok" and transcript_report.segments)
            else None
        )
        weights = self.settings.fusion_config.get("weights")
        fusion = compute_fusion(
            face=face_report,
            voice=voice_report,
            scam_score=scam_input,
            meta_score=meta_score,
            weights=weights,
        )

        # Stage 5: Report
        await self._emit(
            job.scan_id,
            "report",
            "Writing forensic verdict and action playbook",
            96,
        )
        draft = ScanReport(
            scan_id=job.scan_id,
            case_number=job.case_number,
            status="running",
            stage="report",
            created_at=job.created_at,
            timings_ms=TimingsMs(
                total=0,
                detect=detect_ms,
                transcribe=transcribe_ms if job.media.type in ("audio", "video") else 0,
            ),
            media=job.media,
            face=face_report,
            voice=voice_report,
            transcript=transcript_report,
            scam=scam_summary,
            metadata=metadata_report,
            fusion=fusion,
        )
        t_llm = time.perf_counter()
        verdict, actions = await generate_forensic_verdict(draft, self.settings)
        llm_ms = int((time.perf_counter() - t_llm) * 1000)
        total_ms = int((time.perf_counter() - t0) * 1000)

        report = ScanReport(
            scan_id=job.scan_id,
            case_number=job.case_number,
            status="complete",
            stage="report",
            created_at=job.created_at,
            timings_ms=TimingsMs(
                total=total_ms,
                detect=detect_ms,
                transcribe=transcribe_ms if job.media.type in ("audio", "video") else 0,
                llm=llm_ms,
            ),
            media=job.media,
            face=face_report,
            voice=voice_report,
            transcript=transcript_report,
            scam=scam_summary,
            metadata=metadata_report,
            fusion=fusion,
            verdict=verdict,
            actions=actions,
        )

        hiring_repo = getattr(self, "hiring_repo", None)
        stage_row = (
            await hiring_repo.get_stage_by_scan_id(job.scan_id) if hiring_repo is not None else None
        )
        if stage_row is not None:
            from app.hiring.pipeline import process_hiring_stage

            await process_hiring_stage(
                stage_row=stage_row,
                original_path=job.original_path,
                audio_wav_path=audio_wav_path,
                report=report,
                registry=self.registry,
                settings=self.settings,
                hiring_repo=hiring_repo,
                emit_fn=self._emit,
                scan_id=job.scan_id,
            )

        from app.db.storage import save_tree

        await save_tree(self.repo.conn, job.scan_dir)
        if stage_row is not None:
            await save_tree(
                self.repo.conn,
                self.settings.hiring_dir
                / "candidates"
                / stage_row["candidate_id"]
                / stage_row["id"],
            )
        await self.repo.save_complete_report(report)

        self.events.publish(
            StageEvent(
                scan_id=job.scan_id,
                status="complete",
                stage="complete",
                message=(
                    f"Complete. Case {job.case_number} ready ({fusion.score}/100 {fusion.tier})."
                ),
                progress=100,
            )
        )

    def _prepare_audio_track(self, job: ScanJob) -> Path | None:
        if job.media.type == "audio":
            try:
                _, wav_path = convert_audio_to_wav16k(
                    job.original_path,
                    dest_dir=job.scan_dir,
                    sample_rate=16000,
                    max_seconds=None,
                    out_filename="audio.wav",
                )
                return wav_path
            except Exception as exc:
                logger.warning("Audio normalization skipped for %s: %s", job.scan_id, exc)
                return None
        if job.media.type == "video":
            return extract_video_audio(job.original_path, job.scan_dir / "audio.wav")
        return None

    def _detect_modalities(
        self, job: ScanJob, audio_wav_path: Path | None
    ) -> tuple[FaceReport | None, VoiceReport | None, FaceExtraction | None]:
        face: FaceReport | None = None
        voice: VoiceReport | None = None
        extraction: FaceExtraction | None = None

        if job.media.type == "image":
            with Image.open(job.original_path) as img:
                extraction = extract_primary_face(img, landmarker=self.registry.face_landmarker)
                visual = score_visual([img], self.registry, self.settings.synthetic_threshold)
            score = visual.score if visual.score is not None else 0.25
            face = FaceReport(
                status="ok" if extraction.face_found else "no_face",
                score=round(score, 4),
                face_box=list(extraction.face_box) if extraction.face_box else None,
                regions=[],
                detectors=visual.detectors,
                heatmap_note=heatmap_note(visual) if visual.detectors else None,
            )
        elif job.media.type == "video":
            logger.info("Scan %s sampling video frames", job.scan_id)
            sampled = sample_video_frames(
                job.original_path,
                job.scan_dir / "frames",
                max_frames=32,
                landmarker=self.registry.face_landmarker,
                disk_backed=True,
            )
            logger.info("Scan %s scoring %d video frames", job.scan_id, len(sampled))
            face = analyze_video_frames(
                sampled, job.scan_dir, self.registry, self.settings.synthetic_threshold
            )

            logger.info("Scan %s finished visual analysis", job.scan_id)

        if job.media.type in ("audio", "video"):
            if audio_wav_path is not None and self.registry.compact is not None:
                voice = self.registry.compact.audio(audio_wav_path)
            elif audio_wav_path is not None and self.registry.audio_model is not None:
                labels = self.settings.audio_labels
                voice = score_audio_windows(
                    wav_path=audio_wav_path,
                    model=self.registry.audio_model,
                    processor=self.registry.audio_processor,
                    device=self.registry.device,
                    real_index=int(labels.get("real_index", 0)),
                    fake_index=int(labels.get("fake_index", 1)),
                )
            elif audio_wav_path is not None:
                voice = VoiceReport(
                    status="unavailable", reason="Voice detector is not installed on this server."
                )
            else:
                voice = VoiceReport(
                    status="unavailable",
                    reason="Media contains no audio track",
                )
        return face, voice, extraction

    def _examine_forensics(
        self,
        job: ScanJob,
        face: FaceReport | None,
        extraction: FaceExtraction | None,
        audio_wav_path: Path | None,
    ) -> tuple[FaceReport | None, MetadataReport, float, TranscriptReport, ScamSummary]:
        transcript_report = TranscriptReport(
            status="unavailable",
            reason="No audio track",
        )
        scam_summary = ScamSummary()

        if job.media.type == "image":
            meta_report, meta_score = analyze_image_metadata(job.original_path, job.created_at)
            if (
                face is not None
                and extraction is not None
                and self.registry.image_model is not None
                and face.heatmap_note is None
            ):
                try:
                    from app.forensics.gradcam import generate_gradcam_artifacts

                    with Image.open(job.original_path) as img:
                        regions = generate_gradcam_artifacts(
                            img,
                            full_frame_extraction(img, extraction),
                            self.registry.image_model,
                            self.registry.device,
                            job.scan_dir / "heatmap.png",
                        )
                        face.regions = regions
                except Exception as exc:
                    logger.warning("Grad-CAM failed for %s: %s", job.scan_id, exc)
            return face, meta_report, meta_score, transcript_report, scam_summary

        meta_report, meta_score = analyze_av_metadata(job.original_path, job.created_at)
        if audio_wav_path is not None:
            logger.info(
                "Scan %s transcription mode=%s", job.scan_id, self.settings.transcription_backend
            )
            transcript_report = transcribe_audio_file(audio_wav_path, self.registry, self.settings)
            logger.info("Scan %s transcription %s", job.scan_id, transcript_report.status)
            if transcript_report.status == "ok" and transcript_report.segments:
                segs, scam_summary = detect_scam_patterns(transcript_report.segments)
                transcript_report.segments = segs

        return face, meta_report, meta_score, transcript_report, scam_summary
