"""Download the AI-image detector (Apache-2.0) into models/synthetic_model.

Only safetensors weights and config files are fetched. No remote code is run.
Usage: python scripts/download_models.py
"""

from pathlib import Path

from huggingface_hub import snapshot_download

REPO_ID = "haywoodsloan/ai-image-detector-deploy"
TARGET = Path(__file__).resolve().parent.parent / "models" / "synthetic_model"

if __name__ == "__main__":
    snapshot_download(
        REPO_ID,
        local_dir=TARGET,
        allow_patterns=[
            "config.json",
            "preprocessor_config.json",
            "model.safetensors",
            "README.md",
        ],
    )
    print(f"Saved {REPO_ID} to {TARGET}")
