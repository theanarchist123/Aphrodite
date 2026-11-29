from fastapi.testclient import TestClient

from app.main import create_app
from app.settings import Settings


def test_health_endpoint_without_heavy_models():
    settings = Settings(load_models_on_startup=False)
    app = create_app(settings)
    with TestClient(app) as client:
        resp = client.get("/")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["models_loaded"]["image"] is False
    assert data["models_loaded"]["audio"] is False
    assert "template" in data["llm_providers"]


def test_settings_paths_resolve():
    settings = Settings(load_models_on_startup=False)
    assert settings.audio_model_path.name == "audio_model"
    assert settings.image_model_path.name == "EfficientnetV2_model.pth"
    assert settings.fusion_config["weights"]["face"] == 0.40
