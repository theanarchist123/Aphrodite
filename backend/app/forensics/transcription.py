import logging
import threading
from pathlib import Path
from typing import Any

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
        data, _ = sf.read(str(wav_path), dtype="float32")
        if data.size == 0:
            return False
        rms = float(np.sqrt(np.mean(np.square(data))))
        return rms >= min_rms
    except Exception:
        return False


def transcribe_audio_file(
    wav_path: Path,
    registry: ModelRegistry,
    settings: Settings,
) -> TranscriptReport:
    if not wav_path.exists():
        return TranscriptReport(status="unavailable", reason="Audio file missing")

    if not has_speech_energy(wav_path):
        return TranscriptReport(
            status="unavailable",
            reason="No speech energy detected in audio track",
        )

    try:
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
        logger.warning("Whisper transcription unavailable: %s", exc)
        return TranscriptReport(
            status="unavailable",
            reason=f"Transcription unavailable: {exc}",
        )
