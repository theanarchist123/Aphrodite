import logging
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf

from app.schemas import VoiceReport, VoiceWindow

logger = logging.getLogger(__name__)


def resolve_ffmpeg() -> str:
    system_ffmpeg = shutil.which("ffmpeg")
    if system_ffmpeg:
        return system_ffmpeg
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception as exc:
        raise RuntimeError(
            "FFmpeg executable not found on PATH and imageio-ffmpeg fallback unavailable."
        ) from exc


def convert_audio_to_wav16k(
    audio_path: str | Path,
    dest_dir: Path,
    sample_rate: int = 16000,
    max_seconds: float | None = 4.0,
    out_filename: str | None = None,
) -> tuple[np.ndarray, Path]:
    src = Path(audio_path)
    dest_dir.mkdir(parents=True, exist_ok=True)
    name = out_filename or f"converted_{uuid.uuid4().hex}.wav"
    out_wav = dest_dir / name

    if src.suffix.lower() == ".wav":
        data, orig_sr = sf.read(str(src), dtype="float32", always_2d=True)
        mono = data.mean(axis=1)
        if orig_sr == sample_rate:
            if max_seconds is not None:
                mono = mono[: int(max_seconds * sample_rate)]
            sf.write(str(out_wav), mono, sample_rate)
            return mono, out_wav

    ffmpeg_bin = resolve_ffmpeg()
    cmd = [
        ffmpeg_bin,
        "-y",
        "-i",
        str(src),
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(sample_rate),
    ]
    if max_seconds is not None:
        cmd.extend(["-t", str(max_seconds)])
    cmd.extend(["-f", "wav", str(out_wav)])

    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0 or not out_wav.exists():
        raise RuntimeError(f"FFmpeg audio conversion failed: {proc.stderr[-400:]}")

    mono, _ = sf.read(str(out_wav), dtype="float32")
    if mono.ndim > 1:
        mono = mono.mean(axis=1)
    return mono, out_wav


def normalize_window(
    waveform: np.ndarray, sample_rate: int = 16000, window_s: float = 4.0
) -> np.ndarray:
    max_samples = int(window_s * sample_rate)
    wf = waveform.astype(np.float32)
    wf = (wf - wf.mean()) / (wf.std() + 1e-6)
    if len(wf) > max_samples:
        wf = wf[:max_samples]
    elif len(wf) < max_samples:
        wf = np.pad(wf, (0, max_samples - len(wf)), mode="constant")
    return wf


def slice_sliding_windows(
    waveform: np.ndarray,
    sample_rate: int = 16000,
    window_s: float = 4.0,
    hop_s: float = 2.0,
    min_rms: float = 0.004,
) -> list[tuple[float, float, np.ndarray]]:
    win_samples = int(window_s * sample_rate)
    hop_samples = int(hop_s * sample_rate)
    total = len(waveform)
    if total == 0:
        return []

    candidates: list[tuple[float, float, np.ndarray, float]] = []
    if total <= win_samples:
        rms = float(np.sqrt(np.mean(np.square(waveform))))
        candidates.append((0.0, round(total / sample_rate, 2), waveform, rms))
    else:
        pos = 0
        while pos < total:
            end = min(total, pos + win_samples)
            seg = waveform[pos:end]
            # Avoid tiny tail slice < 1s if we already have windows
            if candidates and len(seg) < sample_rate:
                break
            rms = float(np.sqrt(np.mean(np.square(seg))))
            candidates.append(
                (round(pos / sample_rate, 2), round(end / sample_rate, 2), seg, rms)
            )
            if end == total:
                break
            pos += hop_samples

    voiced = [(s, e, seg) for s, e, seg, rms in candidates if rms >= min_rms]
    if not voiced:
        # Keep the single loudest window if whole clip is quiet
        best = max(candidates, key=lambda c: c[3])
        return [(best[0], best[1], best[2])]
    return voiced


def top_third_mean(scores: list[float]) -> float:
    if not scores:
        return 0.0
    k = max(1, len(scores) // 3)
    top = sorted(scores, reverse=True)[:k]
    return float(sum(top) / len(top))


def score_audio_windows(
    wav_path: Path,
    model: Any,
    processor: Any,
    device: Any | None = None,
    real_index: int = 0,
    fake_index: int = 1,
) -> VoiceReport:
    if not wav_path.exists():
        return VoiceReport(status="unavailable", reason="Normalized audio unavailable")

    waveform, sr = sf.read(str(wav_path), dtype="float32")
    if waveform.ndim > 1:
        waveform = waveform.mean(axis=1)
    if sr != 16000:
        raise ValueError(f"Expected 16kHz normalized WAV, got {sr}Hz")

    slices = slice_sliding_windows(waveform, sample_rate=16000, window_s=4.0, hop_s=2.0)
    if not slices:
        return VoiceReport(status="unavailable", reason="Audio track is empty")

    windows: list[VoiceWindow] = []
    batch_waveforms = [
        normalize_window(seg, sample_rate=16000, window_s=4.0) for _, _, seg in slices
    ]

    inputs = processor(
        batch_waveforms,
        sampling_rate=16000,
        return_tensors="pt",
        padding=True,
    )
    if device is not None:
        inputs = {k: v.to(device) for k, v in inputs.items()}

    import torch

    model.eval()
    with torch.no_grad():
        outputs = model(**inputs)
        probs = torch.softmax(outputs.logits, dim=-1).detach().cpu()

    for idx, (start_t, end_t, _) in enumerate(slices):
        p_fake = float(probs[idx, fake_index].item())
        windows.append(
            VoiceWindow(
                id=f"voice-{idx}",
                start=start_t,
                end=end_t,
                score=round(p_fake, 4),
            )
        )

    agg = round(top_third_mean([w.score for w in windows]), 4)
    return VoiceReport(status="ok", score=agg, windows=windows)


def predict_audio(
    audio_path: str | Path,
    model: Any,
    processor: Any,
    dest_dir: Path | None = None,
    device: Any | None = None,
    real_index: int = 0,
    fake_index: int = 1,
) -> dict[str, Any]:
    target_dir = dest_dir or Path(tempfile.gettempdir())
    waveform, saved_wav = convert_audio_to_wav16k(
        audio_path, dest_dir=target_dir, sample_rate=16000, max_seconds=4.0
    )
    norm = normalize_window(waveform, sample_rate=16000, window_s=4.0)

    inputs = processor(norm, sampling_rate=16000, return_tensors="pt", padding=True)
    if device is not None:
        inputs = {k: v.to(device) for k, v in inputs.items()}

    import torch

    model.eval()
    with torch.no_grad():
        outputs = model(**inputs)
        probs = torch.softmax(outputs.logits, dim=-1)[0].detach().cpu()

    prob_fake = float(probs[fake_index].item())
    prob_real = float(probs[real_index].item())
    prediction = "Fake" if prob_fake >= prob_real else "Real"
    confidence = prob_fake if prediction == "Fake" else prob_real

    return {
        "prediction": prediction,
        "fake_probability": round(prob_fake, 6),
        "confidence_score": round(confidence, 6),
        "confidence": f"{confidence * 100:.2f}%",
        "saved_wav_path": str(saved_wav),
    }
