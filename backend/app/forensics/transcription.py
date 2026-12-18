import logging
import threading
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import soundfile as sf

from app.registry import ModelRegistry
from app.schemas import TranscriptReport, TranscriptSegment
from app.settings import Settings

logger = logging.getLogger(__name__)
_WHISPER_LOCK = threading.Lock()


def _get_whisper_model(registry: ModelRegistry, settings: Settings) -> Any:
    if registry.whisper_model is not None:
        return registry.whisper_model
    with _WHISPER_LOCK:
        if registry.whisper_model is None:
            from faster_whisper import WhisperModel

            device = "cuda" if settings.device.lower() == "cuda" else "cpu"
            compute_type = settings.whisper_compute_type if device == "cpu" else "float16"
            registry.whisper_model = WhisperModel(
                settings.whisper_model,
                device=device,
                compute_type=compute_type,
            )
    return registry.whisper_model


def has_speech_energy(wav_path: Path, min_rms: float = 0.004) -> bool:
    try:
        energy = 0.0
        count = 0
        for block in sf.blocks(str(wav_path), blocksize=16384, dtype="float32"):
            energy += float(np.sum(np.square(block), dtype=np.float64))
            count += block.size
        return count > 0 and energy >= count * min_rms**2
    except Exception:
        return False


def _groq_transcript(wav_path: Path, settings: Settings) -> TranscriptReport:
    if not settings.groq_api_key.strip():
        return TranscriptReport(status="unavailable", reason="Groq transcription is not configured")
    with wav_path.open("rb") as audio:
        response = httpx.post(
            "https://api.groq.com/openai/v1/audio/transcriptions",
            headers={"Authorization": f"Bearer {settings.groq_api_key}"},
            files={"file": ("audio.wav", audio, "audio/wav")},
            data={"model": "whisper-large-v3-turbo", "response_format": "verbose_json"},
            timeout=httpx.Timeout(30, connect=5),
        )
    response.raise_for_status()
    result = response.json()
    segments = [
        TranscriptSegment(
            id=f"seg-{idx}",
            start=round(float(seg["start"]), 2),
            end=round(float(seg["end"]), 2),
            text=seg["text"].strip(),
        )
        for idx, seg in enumerate(result["segments"])
        if seg.get("text", "").strip()
    ]
    return TranscriptReport(
        status="ok" if segments else "unavailable",
        reason=None if segments else "No spoken words recognized",
        language=result.get("language"),
        segments=segments,
    )


def transcribe_audio_file(
    wav_path: Path,
    registry: ModelRegistry,
    settings: Settings,
) -> TranscriptReport:
    if not wav_path.exists():
        return TranscriptReport(status="unavailable", reason="Audio file missing")

    backend = settings.transcription_backend
    if backend == "off":
        return TranscriptReport(
            status="unavailable",
            reason="Transcription and speech-based scam checks are disabled on this server.",
        )

    if not has_speech_energy(wav_path):
        return TranscriptReport(
            status="unavailable",
            reason="No speech energy detected in audio track",
        )

    try:
        if backend == "groq":
            return _groq_transcript(wav_path, settings)
        model = _get_whisper_model(registry, settings)
        segments_iter, info = model.transcribe(
            str(wav_path),
            vad_filter=True,
            word_timestamps=True,
        )
        segments: list[TranscriptSegment] = []
        for idx, seg in enumerate(segments_iter):
            text = (seg.text or "").strip()
            if not text:
                continue
            segments.append(
                TranscriptSegment(
                    id=f"seg-{idx}",
                    start=round(float(seg.start), 2),
                    end=round(float(seg.end), 2),
                    text=text,
                    flags=[],
                )
            )
        if not segments:
            return TranscriptReport(
                status="unavailable",
                reason="No spoken words recognized",
                language=getattr(info, "language", None),
            )
        return TranscriptReport(
            status="ok",
            language=getattr(info, "language", None),
            segments=segments,
        )
    except Exception as exc:
        logger.warning("%s transcription unavailable (%s)", backend, type(exc).__name__)
        return TranscriptReport(
            status="unavailable",
            reason="Transcription failed. Speech-based scam checks were skipped.",
        )
