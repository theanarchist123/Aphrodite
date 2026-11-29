from __future__ import annotations

from pathlib import Path
from typing import Any

from PIL import Image, ImageOps
from ulid import ULID

from app.detectors.audio_detection import convert_audio_to_wav16k
from app.hiring.embeddings import (
    FaceEmbeddingResult,
    VoiceEmbeddingResult,
    extract_face_embedding,
    extract_voice_embedding,
)
from app.hiring.matching import compare_modality_vectors
from app.hiring.schemas import CompareResult, CompareSideSummary, ComparisonBand
from app.pipeline.media_io import detect_mime_from_bytes, enforce_size_limit
from app.pipeline.video_pipeline import extract_video_audio, sample_video_frames
from app.registry import ModelRegistry
from app.settings import Settings


def _process_single_side(
    label: str,
    data: bytes,
    filename: str,
    side_dir: Path,
    url_prefix: str,
    registry: ModelRegistry,
    settings: Settings,
) -> tuple[CompareSideSummary, FaceEmbeddingResult | None, VoiceEmbeddingResult | None]:
    media_type, _mime, ext = detect_mime_from_bytes(data, filename=filename)
    enforce_size_limit(media_type, len(data), settings)

    side_dir.mkdir(parents=True, exist_ok=True)
    orig_path = side_dir / f"original{ext}"
    orig_path.write_bytes(data)

    h_cfg = settings.hiring_config
    q_cfg = h_cfg.get("quality", {})
    min_w = int(q_cfg.get("min_face_width_px", 80))
    min_blur = float(q_cfg.get("min_blur_variance", 40.0))
    min_speech = float(q_cfg.get("min_speech_seconds", 10.0))

    face_res: FaceEmbeddingResult | None = None
    voice_res: VoiceEmbeddingResult | None = None
    best_frame_urls: list[str] = []
    audio_url: str | None = None

    if media_type == "image":
        with Image.open(orig_path) as raw_img:
            fixed = ImageOps.exif_transpose(raw_img).convert("RGB")
            embedder = registry.ensure_face_embedder()
            face_res = extract_face_embedding(
                [fixed],
                embedder=embedder,
                device=registry.device,
                landmarker=registry.face_landmarker,
                min_face_width_px=min_w,
                min_blur_variance=min_blur,
            )
            strip_img = fixed.copy()
            strip_img.thumbnail((320, 320), Image.Resampling.LANCZOS)
            strip_path = side_dir / "frame_000.webp"
            strip_img.save(strip_path, format="WEBP", quality=85)
            best_frame_urls.append(f"{url_prefix}/frame_000.webp")

    elif media_type == "video":
        sampled = sample_video_frames(
            orig_path,
            side_dir / "frames",
            max_frames=32,
            landmarker=registry.face_landmarker,
        )
        images = [s.image for s in sampled]
        embedder = registry.ensure_face_embedder()
        face_res = extract_face_embedding(
            images,
            embedder=embedder,
            device=registry.device,
            landmarker=registry.face_landmarker,
            min_face_width_px=min_w,
            min_blur_variance=min_blur,
        )
        chosen = face_res.best_frame_indices or list(range(min(6, len(sampled))))
        for idx, frame_idx in enumerate(chosen[:6]):
            th = sampled[frame_idx].image.copy()
            th.thumbnail((320, 320), Image.Resampling.LANCZOS)
            fname = f"frame_{idx:03d}.webp"
            th.save(side_dir / fname, format="WEBP", quality=85)
            best_frame_urls.append(f"{url_prefix}/{fname}")

        wav = extract_video_audio(orig_path, side_dir / "audio.wav")
        if wav is not None:
            audio_url = f"{url_prefix}/audio.wav"
            v_emb = registry.ensure_voice_embedder(
                cache_dir=str(settings.hiring_dir / "voice_cache")
            )
            voice_res = extract_voice_embedding(
                wav, embedder=v_emb, min_speech_seconds=min_speech
            )

    elif media_type == "audio":
        _, wav = convert_audio_to_wav16k(
            orig_path,
            dest_dir=side_dir,
            sample_rate=16000,
            max_seconds=None,
            out_filename="audio.wav",
        )
        audio_url = f"{url_prefix}/audio.wav"
        v_emb = registry.ensure_voice_embedder(
            cache_dir=str(settings.hiring_dir / "voice_cache")
        )
        voice_res = extract_voice_embedding(
            wav, embedder=v_emb, min_speech_seconds=min_speech
        )

    summary = CompareSideSummary(
        label=label,
        filename=filename,
        media_type=media_type,
        face_quality=face_res.quality if face_res else None,
        voice_quality=voice_res.quality if voice_res else None,
        best_frames=best_frame_urls,
        audio_url=audio_url,
    )
    return summary, face_res, voice_res


def compare_two_files(
    data_a: bytes,
    filename_a: str,
    data_b: bytes,
    filename_b: str,
    registry: ModelRegistry,
    settings: Settings,
    thresholds_override: dict[str, Any] | None = None,
) -> CompareResult:
    compare_id = str(ULID())
    cmp_dir = settings.hiring_dir / "compares" / compare_id
    th = thresholds_override or settings.hiring_config.get("thresholds", {})

    side_a, face_a, voice_a = _process_single_side(
        label="Stage A",
        data=data_a,
        filename=filename_a,
        side_dir=cmp_dir / "a",
        url_prefix=f"/api/hiring/compare/{compare_id}/a",
        registry=registry,
        settings=settings,
    )
    side_b, face_b, voice_b = _process_single_side(
        label="Stage B",
        data=data_b,
        filename=filename_b,
        side_dir=cmp_dir / "b",
        url_prefix=f"/api/hiring/compare/{compare_id}/b",
        registry=registry,
        settings=settings,
    )

    face_match = None
    if face_a is not None and face_b is not None:
        face_match = compare_modality_vectors(
            face_a.vector,
            face_b.vector,
            quality_a=face_a.quality.status,
            quality_b=face_b.quality.status,
            match_threshold=float(th.get("face_match", 0.75)),
            mismatch_threshold=float(th.get("face_mismatch", 0.55)),
        )

    voice_match = None
    if voice_a is not None and voice_b is not None:
        voice_match = compare_modality_vectors(
            voice_a.candidate_vector,
            voice_b.candidate_vector,
            quality_a=voice_a.quality.status,
            quality_b=voice_b.quality.status,
            match_threshold=float(th.get("voice_match", 0.70)),
            mismatch_threshold=float(th.get("voice_mismatch", 0.45)),
        )

    bands = [m.band for m in (face_match, voice_match) if m is not None]
    if "mismatch" in bands:
        overall: ComparisonBand = "mismatch"
        summary = (
            "At least one modality falls below the match threshold "
            "and shows a candidate mismatch."
        )
    elif "review" in bands:
        overall = "review"
        summary = "Signal quality or borderline similarity requires human review."
    elif "match" in bands:
        overall = "match"
        summary = "Observed face and/or voice embeddings are consistent across both uploads."
    else:
        overall = "unavailable"
        summary = "Comparable face or voice signals were unavailable across these two files."

    return CompareResult(
        compare_id=compare_id,
        side_a=side_a,
        side_b=side_b,
        face=face_match,
        voice=voice_match,
        overall_band=overall,
        summary=summary,
    )
