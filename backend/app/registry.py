import logging
from dataclasses import dataclass, field
from typing import Any

from app.detectors.compact import CompactDetectors
from app.detectors.synthetic_detector import load_synthetic_model
from app.settings import Settings

logger = logging.getLogger(__name__)


@dataclass
class ModelRegistry:
    device: Any
    image_model: Any = None
    audio_model: Any = None
    compact: CompactDetectors | None = None
    audio_processor: Any = None
    whisper_model: Any = None
    face_landmarker: Any = None
    synthetic_model: Any = None
    synthetic_processor: Any = None
    face_embedder: Any = None
    voice_embedder: Any = None
    load_errors: dict[str, str] = field(default_factory=dict)

    def status(self) -> dict[str, bool]:
        return {
            "image": self.compact is not None or self.image_model is not None,
            "audio": self.compact is not None
            or (self.audio_model is not None and self.audio_processor is not None),
            "whisper": self.whisper_model is not None,
            "face_landmarker": self.face_landmarker is not None,
            "synthetic": self.synthetic_model is not None,
            "face_embedder": self.face_embedder is not None,
            "voice_embedder": self.voice_embedder is not None,
        }

    def load_core_models(self, settings: Settings) -> None:
        self.load_image_model(settings)
        self.load_audio_model(settings)
        self.load_face_landmarker(settings)
        self.load_synthetic_detector(settings)

    def load_synthetic_detector(self, settings: Settings) -> None:
        model_dir = settings.synthetic_model_path
        if not (model_dir / "model.safetensors").exists():
            self.load_errors["synthetic"] = (
                f"AI-image detector not found at {model_dir}. "
                "Run: python scripts/download_models.py"
            )
            logger.warning(self.load_errors["synthetic"])
            return
        try:
            self.synthetic_processor, self.synthetic_model = load_synthetic_model(
                model_dir, self.device
            )
        except Exception as exc:
            self.load_errors["synthetic"] = str(exc)
            logger.warning("AI-image detector failed to load: %s", exc)

    def load_face_landmarker(self, settings: Settings) -> None:
        task_path = settings.face_landmarker_path
        if not task_path.exists():
            self.load_errors["face_landmarker"] = f"FaceLandmarker asset not found at {task_path}"
            return
        try:
            from mediapipe.tasks import python as mp_python
            from mediapipe.tasks.python import vision

            opts = vision.FaceLandmarkerOptions(
                base_options=mp_python.BaseOptions(model_asset_path=str(task_path)),
                num_faces=3,
                min_face_detection_confidence=0.4,
            )
            self.face_landmarker = vision.FaceLandmarker.create_from_options(opts)
        except Exception as exc:
            self.load_errors["face_landmarker"] = str(exc)

    def load_image_model(self, settings: Settings) -> None:
        img_path = settings.image_model_path
        if not img_path.exists():
            self.load_errors["image"] = f"Image model weights not found at {img_path}"
            return
        import torch

        from app.detectors.image_detection import EfficientNetV2

        model = EfficientNetV2()
        try:
            state = torch.load(img_path, map_location=self.device, weights_only=True)
        except TypeError:
            state = torch.load(img_path, map_location=self.device)
        model.load_state_dict(state)
        model.to(self.device)
        model.eval()
        self.image_model = model

    def load_audio_model(self, settings: Settings) -> None:
        aud_path = settings.audio_model_path
        if not aud_path.exists():
            self.load_errors["audio"] = f"Audio model directory not found at {aud_path}"
            return
        from transformers import Wav2Vec2ForSequenceClassification, Wav2Vec2Processor

        self.audio_processor = Wav2Vec2Processor.from_pretrained(str(aud_path))
        model = Wav2Vec2ForSequenceClassification.from_pretrained(str(aud_path))
        model.to(self.device)
        model.eval()
        self.audio_model = model

    def close(self) -> None:
        if self.face_landmarker is not None and hasattr(self.face_landmarker, "close"):
            try:
                self.face_landmarker.close()
            except Exception:
                pass
            self.face_landmarker = None

    def ensure_face_embedder(self) -> Any:
        if self.compact is not None:
            return None  # Avoid downloading a second PyTorch stack during candidate uploads.
        if self.face_embedder is not None:
            return self.face_embedder
        try:
            from facenet_pytorch import InceptionResnetV1

            model = InceptionResnetV1(pretrained="vggface2").eval().to(self.device)
            self.face_embedder = model
        except Exception as exc:
            self.load_errors["face_embedder"] = str(exc)
            logger.warning("Face embedder load failed: %s", exc)
        return self.face_embedder

    def ensure_voice_embedder(self, cache_dir: str | None = None) -> Any:
        if self.compact is not None:
            return None  # Avoid downloading a second PyTorch stack during candidate uploads.
        if self.voice_embedder is not None:
            return self.voice_embedder
        try:
            from speechbrain.inference.speaker import EncoderClassifier

            kwargs: dict[str, Any] = {
                "source": "speechbrain/spkrec-ecapa-voxceleb",
                "run_opts": {"device": str(self.device)},
            }
            if cache_dir:
                kwargs["savedir"] = cache_dir
            self.voice_embedder = EncoderClassifier.from_hparams(**kwargs)
        except Exception as exc:
            self.load_errors["voice_embedder"] = str(exc)
            logger.warning("Voice embedder load failed: %s", exc)
        return self.voice_embedder


def create_registry(settings: Settings) -> ModelRegistry:
    if (
        settings.compact_detector_dir
        and settings.load_models_on_startup
        and (settings.render or not settings.image_model_path.is_file())
    ):
        logger.info("Using bundled ONNX video and voice detectors")
        return ModelRegistry(device="cpu", compact=CompactDetectors(settings.compact_detector_dir))

    import torch

    if settings.device.lower() == "cuda" and torch.cuda.is_available():
        device = torch.device("cuda")
    else:
        device = torch.device("cpu")
    registry = ModelRegistry(device=device)
    if settings.load_models_on_startup:
        registry.load_core_models(settings)
    return registry
