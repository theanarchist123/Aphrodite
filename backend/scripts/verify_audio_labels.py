"""Empirically verify Wav2Vec2 audio label mapping against real/fake clips from git HEAD."""

import subprocess
import tempfile
from pathlib import Path

import soundfile as sf
import torch

from app.detectors.audio_detection import normalize_window
from app.registry import create_registry
from app.settings import Settings

REAL_CLIPS = [
    "backend/test/real/audio1.wav",
    "backend/test/real/audio2.wav",
    "backend/test/real/audio3.wav",
    "backend/test/real/audio4.wav",
    "backend/test/real/audio_20250505_051114_211192_5fc45c7a.wav",
]

FAKE_CLIPS = [
    "backend/test/deepfakes/audio_20250505_051120_678299_e59b93de.wav",
    "backend/test/deepfakes/audio_20250505_051120_689110_c0ca0d1b.wav",
    "backend/test/deepfakes/audio_20250505_051120_701126_b3a20162.wav",
    "backend/test/deepfakes/audio_20250505_051120_712371_30331aa9.wav",
    "backend/test/deepfakes/audio_20250505_051120_923726_4357431f.wav",
]


def main() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    settings = Settings(load_models_on_startup=True)
    registry = create_registry(settings)
    assert registry.audio_model is not None and registry.audio_processor is not None

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        for kind, clips in [("REAL", REAL_CLIPS), ("FAKE", FAKE_CLIPS)]:
            print(f"\n=== {kind} CLIPS ===")
            for git_rel in clips:
                out_file = tmp_path / Path(git_rel).name
                blob = subprocess.check_output(
                    ["git", "-C", str(repo_root), "show", f"HEAD:{git_rel}"]
                )
                out_file.write_bytes(blob)
                data, sr = sf.read(str(out_file), dtype="float32", always_2d=True)
                mono = data.mean(axis=1)
                if sr != 16000:
                    import torchaudio

                    resampler = torchaudio.transforms.Resample(sr, 16000)
                    mono = resampler(torch.from_numpy(mono)).numpy()
                norm = normalize_window(mono, sample_rate=16000, window_s=4.0)
                inputs = registry.audio_processor(
                    norm, sampling_rate=16000, return_tensors="pt", padding=True
                )
                with torch.no_grad():
                    logits = registry.audio_model(**inputs).logits
                    probs = torch.softmax(logits, dim=-1)[0].tolist()
                print(
                    f"  {out_file.name}: idx0={probs[0]:.4f}, idx1={probs[1]:.4f}, argmax={logits.argmax().item()}"
                )


if __name__ == "__main__":
    main()
