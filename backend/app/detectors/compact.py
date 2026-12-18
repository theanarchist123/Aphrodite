"""CPU inference for the pinned four-bit Studio models, one session at a time."""

import threading
from collections.abc import Sequence
from contextlib import nullcontext
from pathlib import Path

import numpy as np
import soundfile as sf
from PIL import Image, ImageOps

from app.detectors.audio_detection import slice_sliding_windows, top_third_mean
from app.schemas import VoiceReport, VoiceWindow

_LOCK = threading.Lock()


def _session(path: Path):
    import onnxruntime as ort

    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    opts.enable_cpu_mem_arena = False
    opts.enable_mem_pattern = False
    opts.add_session_config_entry("session.disable_prepacking", "1")
    return ort.InferenceSession(str(path), opts, providers=["CPUExecutionProvider"])


def _probability(session, name: str, values: np.ndarray) -> float:
    # Both pinned model configs use class 1 for fake and class 0 for real.
    logits = session.run(None, {name: values})[0][0]
    if logits.shape != (2,) or not np.isfinite(logits).all():
        raise ValueError("Invalid detector output")
    exp = np.exp(logits - logits.max())
    return float(exp[1] / exp.sum())


class CompactDetectors:
    def __init__(self, directory: Path):
        self.visual = directory / "visual.onnx"
        self.voice = directory / "voice.onnx"
        for path in (self.visual, self.voice):
            if not path.is_file():
                raise FileNotFoundError(f"Bundled detector missing: {path}")

    def frames(self, images: Sequence[Image.Image | Path]) -> list[float]:
        scores = []
        with _LOCK:
            session = _session(self.visual)
            try:
                for source in images:
                    ctx = Image.open(source) if isinstance(source, Path) else nullcontext(source)
                    with ctx as image:
                        rgb = ImageOps.exif_transpose(image).convert("RGB")
                        resized = rgb.resize((224, 224), Image.Resampling.BILINEAR)
                        data = np.asarray(resized, dtype=np.float32) / 127.5 - 1
                        tensor = np.ascontiguousarray(data.transpose(2, 0, 1)[None])
                        scores.append(_probability(session, "pixel_values", tensor))
            finally:
                del session
        return scores

    def audio(self, path: Path) -> VoiceReport:
        data, rate = sf.read(path, dtype="float32")
        if rate != 16000 or data.ndim != 1:
            raise ValueError("Expected mono 16 kHz audio")
        windows = []
        with _LOCK:
            session = _session(self.voice)
            try:
                for start, end, samples in slice_sliding_windows(data):
                    if len(samples) < 1600 or np.mean(samples**2) < 0.004**2:
                        continue
                    normalized = (samples - samples.mean()) / np.sqrt(samples.var() + 1e-7)
                    score = _probability(
                        session, "input_values", normalized[None].astype("float32")
                    )
                    windows.append(
                        VoiceWindow(
                            id=f"voice-{len(windows)}", start=start, end=end, score=round(score, 4)
                        )
                    )
            finally:
                del session
        if not windows:
            return VoiceReport(status="unavailable", reason="Audio is too short or quiet")
        return VoiceReport(
            status="ok",
            score=round(top_third_mean([w.score for w in windows]), 4),
            windows=windows,
        )
