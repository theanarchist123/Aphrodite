"""Bundle the CPU detectors at image build time. Never download weights during a scan."""

import hashlib
import shutil
import tempfile
from pathlib import Path
from urllib.request import urlopen

TARGET = Path(__file__).resolve().parents[1] / "models" / "compact"
MODELS = {
    "visual": (
        "onnx-community/Deep-Fake-Detector-v2-Model-ONNX",
        "4ea3d66dfb1bedca29727c6a0c6fa061d5f3f9c9",
        "e239476e94466b225d490147c2f3c1ea64e969f0e09ae4f772e15a16d8e393a9",
    ),
    "voice": (
        "ai8shiro/deepfake-audio-wav2vec2-ONNX",
        "78a7991b7f413bd6ce15efd7cb27000736acc78a",
        "8bf3d10c3dcfc5a485396998453e2474da6bf498fe01b4403ceb76e9a4a0ca11",
    ),
}


def install() -> None:
    TARGET.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=TARGET) as tmp:
        for name, (repo, revision, sha) in MODELS.items():
            target = TARGET / f"{name}.onnx"
            url = f"https://huggingface.co/{repo}/resolve/{revision}/onnx/model_q4.onnx"
            print(f"Fetching {repo} at {revision}", flush=True)
            path = Path(tmp) / target.name
            with urlopen(url, timeout=120) as response, path.open("wb") as out:
                shutil.copyfileobj(response, out, length=1024 * 1024)
            with path.open("rb") as data:
                if hashlib.file_digest(data, "sha256").hexdigest() != sha:
                    raise ValueError(f"Checksum mismatch for {name}")
            path.replace(target)


if __name__ == "__main__":
    install()
