from __future__ import annotations

import logging
import shutil
from pathlib import Path
from typing import Any

from PIL import Image

from app.hiring.embeddings import (
    extract_face_embedding,
    extract_voice_embedding,
    pack_vector,
    unpack_vector,
)
from app.hiring.matching import compare_modality_vectors, cosine_similarity
from app.hiring.repository import HiringRepository
from app.hiring.schemas import (
    FaceQualityReport,
    SpeakerTurnSegment,
    StageDetectorSummary,
    StageQualitySummary,
    VoiceQualityReport,
)
from app.pipeline.video_pipeline import sample_video_frames
from app.registry import ModelRegistry
from app.schemas import ScanReport
from app.settings import Settings

logger = logging.getLogger(__name__)


def _extract_stage_sync(
    *,
    candidate_id: str,
    stage_id: str,
    media_type: str,
    original_path: Path,
    audio_wav_path: Path | None,
    report: ScanReport,
    registry: ModelRegistry,
    settings: Settings,
    candidate_cluster_override: int | None = None,
) -> dict[str, Any]:
    """Extract face/voice embeddings and artifact thumbnails synchronously in a worker thread."""
    stage_dir = settings.hiring_dir / "candidates" / candidate_id / stage_id
    frames_dir = stage_dir / "frames"
    frames_dir.mkdir(parents=True, exist_ok=True)

    q_cfg = settings.hiring_config.get("quality", {})
    min_face_px = int(q_cfg.get("min_face_width_px", 80))
    min_blur = float(q_cfg.get("min_blur_variance", 40.0))
    min_speech = float(q_cfg.get("min_speech_seconds", 10.0))

    images: list[Image.Image] = []
    if media_type == "image":
        with Image.open(original_path) as im:
            images.append(im.convert("RGB"))
    elif media_type == "video":
        tmp_frames = stage_dir / "_sampled"
        sampled = sample_video_frames(
            original_path,
            tmp_frames,
            max_frames=16,
            landmarker=registry.face_landmarker,
        )
        for sf in sampled:
            try:
                images.append(sf.image.convert("RGB"))
            except Exception:
                continue

    face_res = None
    frame_urls: list[str] = []
    if media_type in ("image", "video") and images:
        face_embedder = registry.ensure_face_embedder()
        face_res = extract_face_embedding(
            images,
            embedder=face_embedder,
            device=registry.device,
            landmarker=registry.face_landmarker,
            min_face_width_px=min_face_px,
            min_blur_variance=min_blur,
        )
        saved_frames = (
            [images[i] for i in face_res.best_frame_indices if i < len(images)]
            if face_res.best_frame_indices
            else images[:3]
        )
        for idx, frame in enumerate(saved_frames[:6]):
            fname = f"frame_{idx:02d}.webp"
            frame.save(frames_dir / fname, format="WEBP", quality=85)
            frame_urls.append(f"/api/candidates/{candidate_id}/media/{stage_id}/{fname}")

    voice_res = None
    saved_wav: Path | None = None
    if audio_wav_path is not None and audio_wav_path.exists():
        saved_wav = stage_dir / "audio.wav"
        if audio_wav_path.resolve() != saved_wav.resolve():
            shutil.copy2(audio_wav_path, saved_wav)
        voice_embedder = registry.ensure_voice_embedder()
        voice_res = extract_voice_embedding(
            saved_wav,
            embedder=voice_embedder,
            min_speech_seconds=min_speech,
            candidate_cluster_override=candidate_cluster_override,
        )

    detectors: list[StageDetectorSummary] = []
    if report.face and report.face.detectors:
        for d in report.face.detectors:
            detectors.append(
                StageDetectorSummary(
                    id=d.id,
                    flagged=bool(d.flagged),
                    score=getattr(d, "raw_score", getattr(d, "score", None)),
                )
            )
    elif report.face and report.face.status == "ok":
        detectors.append(
            StageDetectorSummary(
                id="face_detector",
                flagged=bool(report.face.score >= 0.70),
                score=report.face.score,
            )
        )
    if report.voice and report.voice.status == "ok":
        detectors.append(
            StageDetectorSummary(
                id="voice_detector",
                flagged=bool(report.voice.score >= 0.70),
                score=report.voice.score,
            )
        )

    face_q: FaceQualityReport | None = face_res.quality if face_res else None
    voice_q: VoiceQualityReport | None = voice_res.quality if voice_res else None
    quality_summary = StageQualitySummary(
        face=face_q.status if face_q else None,
        voice=voice_q.status if voice_q else None,
        candidate_speech_s=voice_q.candidate_speech_s if voice_q else None,
        face_detail=face_q,
        voice_detail=voice_q,
    )

    speaker_turns: list[SpeakerTurnSegment] = list(voice_res.turns) if voice_res else []
    return {
        "face_res": face_res,
        "voice_res": voice_res,
        "quality_summary": quality_summary,
        "detectors": detectors,
        "speaker_turns": speaker_turns,
        "frame_urls": frame_urls,
    }


async def recompute_candidate_links(
    *,
    candidate_id: str,
    hiring_repo: HiringRepository,
    settings: Settings,
) -> None:
    """Compare all stages of a candidate sequentially and refresh comparison rows."""
    t_cfg = settings.hiring_config.get("thresholds", {})
    face_match = float(t_cfg.get("face_match", 0.75))
    face_mismatch = float(t_cfg.get("face_mismatch", 0.55))
    voice_match = float(t_cfg.get("voice_match", 0.70))
    voice_mismatch = float(t_cfg.get("voice_mismatch", 0.50))

    emb_rows = await hiring_repo.get_candidate_embeddings(candidate_id)
    case = await hiring_repo.get_candidate(candidate_id)
    if case is None or len(case.stages) < 2:
        await hiring_repo.recompute_candidate_status(candidate_id)
        return

    by_stage_mod: dict[tuple[str, str], tuple[Any, str]] = {}
    for er in emb_rows:
        vec = unpack_vector(er["vector_blob"]) if er["vector_blob"] else None
        by_stage_mod[(er["stage_id"], er["modality"])] = (vec, er["quality"])

    stages = case.stages
    for i in range(len(stages) - 1):
        sa = stages[i]
        sb = stages[i + 1]
        for mod, m_th, mm_th in (
            ("face", face_match, face_mismatch),
            ("voice", voice_match, voice_mismatch),
        ):
            va, qa = by_stage_mod.get((sa.id, mod), (None, "unavailable"))
            vb, qb = by_stage_mod.get((sb.id, mod), (None, "unavailable"))
            res = compare_modality_vectors(va, vb, qa, qb, m_th, mm_th)
            if res is not None:
                await hiring_repo.save_comparison(
                    candidate_id=candidate_id,
                    stage_a_id=sa.id,
                    stage_b_id=sb.id,
                    modality=mod,
                    similarity=res.similarity,
                    band=res.band,
                    quality_note=res.quality_note,
                )

    await hiring_repo.recompute_candidate_status(candidate_id)


async def process_hiring_stage(
    *,
    stage_row: dict[str, Any],
    original_path: Path,
    audio_wav_path: Path | None,
    report: ScanReport,
    registry: ModelRegistry,
    settings: Settings,
    hiring_repo: HiringRepository,
    emit_fn: Any,
    scan_id: str,
) -> None:
    """Run hiring-specific `embed` and `match` phases after a ScanReport completes."""
    candidate_id = stage_row["candidate_id"]
    stage_id = stage_row["id"]
    media_type = report.media.type

    await emit_fn(
        scan_id,
        "embed",
        "Extracting candidate face and voice identity signals",
        97,
    )

    import asyncio

    extracted = await asyncio.to_thread(
        _extract_stage_sync,
        candidate_id=candidate_id,
        stage_id=stage_id,
        media_type=media_type,
        original_path=original_path,
        audio_wav_path=audio_wav_path,
        report=report,
        registry=registry,
        settings=settings,
    )

    q_sum: StageQualitySummary = extracted["quality_summary"]
    await hiring_repo.update_stage_analysis(
        stage_id=stage_id,
        face_quality=q_sum.face,
        voice_quality=q_sum.voice,
        candidate_speech_s=q_sum.candidate_speech_s,
        quality_summary=q_sum,
        detectors=extracted["detectors"],
        speaker_turns=extracted["speaker_turns"],
        frame_urls=extracted["frame_urls"],
    )

    face_res = extracted["face_res"]
    if face_res is not None:
        blob = pack_vector(face_res.vector) if face_res.vector is not None else b""
        await hiring_repo.save_embedding(
            candidate_id=candidate_id,
            stage_id=stage_id,
            modality="face",
            vector_blob=blob,
            quality=face_res.quality.status,
            frames_used=face_res.quality.frames_used,
            model_name="InceptionResnetV1-vggface2",
        )

    voice_res = extracted["voice_res"]
    if voice_res is not None:
        blob = (
            pack_vector(voice_res.candidate_vector)
            if voice_res.candidate_vector is not None
            else b""
        )
        await hiring_repo.save_embedding(
            candidate_id=candidate_id,
            stage_id=stage_id,
            modality="voice",
            vector_blob=blob,
            quality=voice_res.quality.status,
            speech_seconds=voice_res.quality.candidate_speech_s,
            model_name="speechbrain-ecapa-voxceleb",
        )

    await emit_fn(
        scan_id,
        "match",
        "Matching stage against earlier candidate rounds",
        99,
    )
    await recompute_candidate_links(
        candidate_id=candidate_id,
        hiring_repo=hiring_repo,
        settings=settings,
    )
    await check_cross_candidate_doppelgangers(
        candidate_id=candidate_id,
        stage_id=stage_id,
        face_vec=face_res.vector if (face_res and face_res.quality.status == "good") else None,
        voice_vec=(
            voice_res.candidate_vector
            if (voice_res and voice_res.quality.status == "good")
            else None
        ),
        hiring_repo=hiring_repo,
        settings=settings,
    )


async def check_cross_candidate_doppelgangers(
    *,
    candidate_id: str,
    stage_id: str,
    face_vec: Any,
    voice_vec: Any,
    hiring_repo: HiringRepository,
    settings: Settings,
) -> None:
    """Compare high-quality embeddings against other candidates in the DB."""
    t_cfg = settings.hiring_config.get("thresholds", {})
    thresh = float(t_cfg.get("doppelganger", 0.82))

    for mod, vec in (("face", face_vec), ("voice", voice_vec)):
        if vec is None:
            continue
        others = await hiring_repo.get_other_candidates_good_embeddings(candidate_id, mod)
        for other in others:
            other_vec = unpack_vector(other["vector_blob"])
            if other_vec.size == 0 or other_vec.shape != vec.shape:
                continue
            sim = cosine_similarity(vec, other_vec)
            if sim >= thresh:
                created = await hiring_repo.create_doppelganger_alert(
                    candidate_a_id=candidate_id,
                    stage_a_id=stage_id,
                    candidate_b_id=other["candidate_id"],
                    stage_b_id=other["stage_id"],
                    modality=mod,
                    similarity=sim,
                )
                if created:
                    await hiring_repo.recompute_candidate_status(candidate_id)
                    await hiring_repo.recompute_candidate_status(other["candidate_id"])


async def override_stage_speaker_cluster(
    *,
    candidate_id: str,
    stage_id: str,
    candidate_cluster: int,
    registry: ModelRegistry,
    settings: Settings,
    hiring_repo: HiringRepository,
) -> None:
    """Re-cluster speaker turns using saved WAV and swap candidate cluster (0 or 1)."""
    import asyncio

    wav_path = settings.hiring_dir / "candidates" / candidate_id / stage_id / "audio.wav"
    from app.db.storage import restore
    if not await restore(hiring_repo.conn, wav_path):
        raise ValueError("No saved audio track available for this stage.")

    q_cfg = settings.hiring_config.get("quality", {})
    min_speech = float(q_cfg.get("min_speech_seconds", 10.0))

    voice_embedder = await asyncio.to_thread(registry.ensure_voice_embedder)
    voice_res = await asyncio.to_thread(
        extract_voice_embedding,
        wav_path,
        voice_embedder,
        min_speech,
        0.004,
        candidate_cluster,
    )

    stage_row = await hiring_repo.get_stage_row(candidate_id, stage_id)
    existing_case = await hiring_repo.get_candidate(candidate_id)
    stage_obj = (
        next((s for s in existing_case.stages if s.id == stage_id), None)
        if existing_case
        else None
    )
    existing_q = stage_obj.quality if stage_obj else StageQualitySummary()
    new_q = StageQualitySummary(
        face=existing_q.face,
        voice=voice_res.quality.status,
        candidate_speech_s=voice_res.quality.candidate_speech_s,
        face_detail=existing_q.face_detail,
        voice_detail=voice_res.quality,
    )
    if stage_row is not None:
        await hiring_repo.update_stage_voice_override(
            candidate_id=candidate_id,
            stage_id=stage_id,
            voice_quality=voice_res.quality.status,
            candidate_speech_s=voice_res.quality.candidate_speech_s,
            quality_summary=new_q,
            speaker_turns=voice_res.turns,
        )

    blob = (
        pack_vector(voice_res.candidate_vector)
        if voice_res.candidate_vector is not None
        else b""
    )
    await hiring_repo.save_embedding(
        candidate_id=candidate_id,
        stage_id=stage_id,
        modality="voice",
        vector_blob=blob,
        quality=voice_res.quality.status,
        speech_seconds=voice_res.quality.candidate_speech_s,
        model_name="speechbrain-ecapa-voxceleb",
    )
    await recompute_candidate_links(
        candidate_id=candidate_id,
        hiring_repo=hiring_repo,
        settings=settings,
    )
