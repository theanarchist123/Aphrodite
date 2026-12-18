import os
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent


def _load_yaml_config() -> dict[str, Any]:
    config_path = BACKEND_DIR / "config.yaml"
    if not config_path.exists():
        return {}
    with config_path.open("r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(PROJECT_ROOT / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Aphrodite — Multimodal Deepfake Intelligence API"
    app_version: str = "1.0.0"
    log_level: str = "INFO"

    # Compute & Concurrency
    device: str = "cpu"
    scan_concurrency: int = 1
    compact_detector_dir: Path | None = None
    retain_days: int = 30
    data_dir: Path | None = None
    require_supabase: bool = False
    supabase_db_url: str = Field(default="", repr=False)
    supabase_url: str = ""
    supabase_secret_key: str = Field(default="", repr=False)
    supabase_bucket: str = "aphrodite-private"

    @property
    def cloud_storage(self) -> bool:
        required = {
            "SUPABASE_DB_URL": self.supabase_db_url,
            "SUPABASE_URL": self.supabase_url,
            "SUPABASE_SECRET_KEY": self.supabase_secret_key,
        }
        if not self.require_supabase and not any(required.values()):
            return False
        required["SIGNING_MASTER_KEY"] = self.signing_master_key
        missing = [name for name, value in required.items() if not value.strip()]
        if missing:
            raise ValueError(
                "Missing or blank backend environment variables: " + ", ".join(missing)
            )
        return True

    @property
    def storage_root(self) -> Path | None:
        if self.cloud_storage:
            import hashlib

            project = hashlib.sha256(self.supabase_url.encode()).hexdigest()[:16]
            return ((self.data_dir or BACKEND_DIR / "data") / f"cache-{project}").resolve()
        if self.data_dir:
            return self.data_dir.resolve()
        if self.render:
            for root in (BACKEND_DIR / "data", Path("/var/data")):
                if os.path.ismount(root):
                    return root
        return None

    @property
    def storage_status(self) -> str:
        if self.cloud_storage:
            return "supabase"
        if not self.render:
            return "local"
        for directory in (self.db_path.parent, self.studio_dir):
            if not any(
                os.path.ismount(p) and p.parent != p for p in (directory, *directory.parents)
            ):
                return "ephemeral"
        return "mounted"

    load_models_on_startup: bool = True

    # CORS
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:8080",
        ]
    )

    # Media Limits
    max_image_mb: int = 20
    max_audio_mb: int = 50
    max_video_mb: int = 200
    max_audio_seconds: int = 300
    max_video_seconds: int = 180

    # Render supplies RENDER=true. Never send audio off-host without explicit opt-in.
    render: bool = False
    transcription_mode: Literal["auto", "off", "local", "groq"] = "auto"

    @property
    def transcription_backend(self) -> str:
        if self.transcription_mode == "auto":
            return "off" if self.render or not self.load_models_on_startup else "local"
        return self.transcription_mode

    # Whisper
    whisper_model: str = "small"
    whisper_compute_type: str = "int8"

    # Free LLM Providers
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.1-flash-lite"
    openrouter_api_key: str = ""
    openrouter_model: str = "nvidia/nemotron-3.5-super-vl:free"

    # Studio Auth, Signing & Email
    signing_master_key: str = Field(default="", repr=False)
    session_cookie_name: str = "aphrodite_session"
    session_ttl_hours: int = 168
    studio_public_url: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = Field(default="", repr=False)
    smtp_from: str = "no-reply@aphrodite.local"

    # YAML-backed values
    yaml_config: dict[str, Any] = Field(default_factory=_load_yaml_config)

    @property
    def audio_model_path(self) -> Path:
        raw = self.yaml_config.get("model_path", {}).get("audio", "models/audio_model")
        p = Path(raw)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()

    @property
    def image_model_path(self) -> Path:
        raw = self.yaml_config.get("model_path", {}).get(
            "image", "models/image_model/EfficientnetV2_model.pth"
        )
        p = Path(raw)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()

    @property
    def synthetic_model_path(self) -> Path:
        raw = self.yaml_config.get("model_path", {}).get("synthetic", "models/synthetic_model")
        p = Path(raw)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()

    @property
    def synthetic_threshold(self) -> float:
        return float(self.yaml_config.get("synthetic_detector", {}).get("threshold", 0.9))

    @property
    def face_landmarker_path(self) -> Path:
        raw = self.yaml_config.get("model_path", {}).get(
            "face_landmarker", "models/face_landmarker.task"
        )
        p = Path(raw)
        return p if p.is_absolute() else (BACKEND_DIR / p).resolve()

    @property
    def test_data_dir(self) -> Path:
        root = self.storage_root
        raw = (
            root / "test_data" if root else self.yaml_config.get("test_data_dir", "data/test_data")
        )
        p = Path(raw)
        path = p if p.is_absolute() else (BACKEND_DIR / p).resolve()
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def scans_dir(self) -> Path:
        root = self.storage_root
        raw = root / "scans" if root else self.yaml_config.get("scans_dir", "data/scans")
        p = Path(raw)
        path = p if p.is_absolute() else (BACKEND_DIR / p).resolve()
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def db_path(self) -> Path:
        root = self.storage_root
        raw = (
            root / "aphrodite.db" if root else self.yaml_config.get("db_path", "data/aphrodite.db")
        )
        p = Path(raw)
        path = p if p.is_absolute() else (BACKEND_DIR / p).resolve()
        path.parent.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def audio_labels(self) -> dict[str, Any]:
        return self.yaml_config.get(
            "audio_labels", {"real_index": 0, "fake_index": 1, "verified": False}
        )

    @property
    def fusion_config(self) -> dict[str, Any]:
        return self.yaml_config.get(
            "fusion",
            {
                "weights": {"face": 0.40, "voice": 0.35, "scam": 0.15, "metadata": 0.10},
                "thresholds": {"low": 30, "medium": 55, "high": 80},
            },
        )

    @property
    def hiring_config(self) -> dict[str, Any]:
        return self.yaml_config.get(
            "hiring",
            {
                "thresholds": {
                    "face_match": 0.75,
                    "face_mismatch": 0.55,
                    "voice_match": 0.70,
                    "voice_mismatch": 0.45,
                },
                "quality": {
                    "min_face_width_px": 80,
                    "min_blur_variance": 40.0,
                    "min_speech_seconds": 3.0,
                },
                "retention_days_after_decision": 30,
            },
        )

    @property
    def hiring_dir(self) -> Path:
        path = (self.scans_dir.parent / "hiring").resolve()
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def studio_dir(self) -> Path:
        path = (self.scans_dir.parent / "studio").resolve()
        path.mkdir(parents=True, exist_ok=True)
        return path

    def configured_llm_providers(self) -> list[str]:
        providers: list[str] = []
        if self.groq_api_key.strip():
            providers.append("groq")
        if self.gemini_api_key.strip():
            providers.append("gemini")
        if self.openrouter_api_key.strip():
            providers.append("openrouter")
        providers.append("template")
        return providers


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
