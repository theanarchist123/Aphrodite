import io
import socket
import time

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from PIL import Image

from app.errors import AppError
from app.main import create_app
from app.pipeline.url_ingest import validate_public_url
from app.settings import Settings


@pytest.mark.parametrize(
    "bad_url",
    [
        "file:///etc/passwd",
        "ftp://example.com/a.jpg",
        "http://127.0.0.1/photo.jpg",
        "http://localhost:8000/photo.jpg",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/photo.png",
        "http://192.168.1.1/photo.png",
    ],
)
def test_ssrf_blocks_private_and_non_http_urls(bad_url):
    with pytest.raises(AppError) as exc:
        validate_public_url(bad_url)
    assert exc.value.code == "url_blocked"


@respx.mock
def test_redirect_to_localhost_is_blocked(monkeypatch, tmp_path):
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda host, port: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 80))]
        if host == "public.example"
        else [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 80))],
    )
    respx.head("https://public.example/clip.png").mock(
        return_value=httpx.Response(302, headers={"Location": "http://127.0.0.1/secret.png"})
    )

    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    app = create_app(Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg))
    with TestClient(app) as client:
        resp = client.post("/ingest/preview", json={"url": "https://public.example/clip.png"})
        assert resp.status_code == 400
        assert resp.json()["error"]["code"] == "url_blocked"


@respx.mock
def test_url_preview_and_analyze_success(monkeypatch, tmp_path):
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda host, port: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 443))],
    )
    buf = io.BytesIO()
    Image.new("RGB", (48, 48), color=(80, 90, 100)).save(buf, format="PNG")
    png_bytes = buf.getvalue()

    respx.head("https://cdn.example/face.png").mock(
        return_value=httpx.Response(
            200,
            headers={"Content-Type": "image/png", "Content-Length": str(len(png_bytes))},
        )
    )
    respx.get("https://cdn.example/face.png").mock(
        return_value=httpx.Response(
            200,
            headers={"Content-Type": "image/png"},
            content=png_bytes,
        )
    )

    cfg = {
        "scans_dir": str(tmp_path / "scans"),
        "test_data_dir": str(tmp_path / "test_data"),
        "db_path": str(tmp_path / "aphrodite.db"),
    }
    app = create_app(Settings(_env_file=None, load_models_on_startup=False, yaml_config=cfg))
    with TestClient(app) as client:
        prev = client.post("/ingest/preview", json={"url": "https://cdn.example/face.png"})
        assert prev.status_code == 200
        assert prev.json()["media_type"] == "image"
        assert prev.json()["domain"] == "cdn.example"

        started = client.post("/analyze", json={"url": "https://cdn.example/face.png"})
        assert started.status_code == 202
        sid = started.json()["scan_id"]
        for _ in range(40):
            body = client.get(f"/analyze/{sid}").json()
            if body["status"] == "complete":
                assert body["media"]["source_url"] == "https://cdn.example/face.png"
                break
            time.sleep(0.05)
