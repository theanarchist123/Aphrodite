import io

from PIL import Image, PngImagePlugin

from app.detectors.faces import extract_primary_face
from app.forensics.exif_forensics import analyze_image_metadata
from app.forensics.gradcam import generate_gradcam_artifacts


def test_exif_forensics_flags_editor_and_ai_chunks(tmp_path):
    img_path = tmp_path / "edited.png"
    meta = PngImagePlugin.PngInfo()
    meta.add_text("Software", "Adobe Photoshop 2025")
    meta.add_text("parameters", "portrait of a person, steps: 30")
    Image.new("RGB", (128, 128), color=(90, 100, 110)).save(img_path, pnginfo=meta)

    report, score = analyze_image_metadata(img_path, "2026-11-29T12:00:00Z")
    assert report.anomaly_count >= 2
    assert score > 0.5
    ids = {f.id: f for f in report.fields}
    assert ids["meta-software"].status == "anomaly"
    assert ids["meta-ai-chunk"].status == "anomaly"


def test_exif_forensics_stripped_jpg_weak_signal(tmp_path):
    jpg_path = tmp_path / "stripped.jpg"
    Image.new("RGB", (64, 64), color=(150, 150, 150)).save(jpg_path, format="JPEG")

    report, score = analyze_image_metadata(jpg_path, "2026-11-29T12:00:00Z")
    assert report.anomaly_count == 0
    assert 0.0 < score < 0.35


def test_face_extraction_no_face_graceful_fallback():
    blank = Image.new("RGB", (120, 100), color=(20, 20, 20))
    ext = extract_primary_face(blank, landmarker=None)
    assert ext.face_found is False
    assert ext.crop_box == (0, 0, 120, 100)


def test_gradcam_rgba_rendering_with_tiny_conv_model(tmp_path):
    import torch
    import torch.nn as nn

    class TinyHead(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.conv_head = nn.Conv2d(3, 8, kernel_size=3, padding=1)

    class TinyClassifier(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.base_model = TinyHead()
            self.pool = nn.AdaptiveAvgPool2d(1)
            self.fc = nn.Linear(8, 1)
            for p in self.base_model.parameters():
                p.requires_grad = False

        def forward(self, x: torch.Tensor) -> torch.Tensor:
            feats = torch.relu(self.base_model.conv_head(x))
            pooled = self.pool(feats).flatten(1)
            return self.fc(pooled).squeeze(1)

    img = Image.new("RGB", (200, 200), color=(140, 110, 95))
    ext = extract_primary_face(img, landmarker=None)
    ext.region_polygons = {
        "eyes": [(0.25, 0.3), (0.75, 0.3), (0.75, 0.45), (0.25, 0.45)]
    }
    model = TinyClassifier()
    out_png = tmp_path / "heatmap.png"
    regions = generate_gradcam_artifacts(img, ext, model, torch.device("cpu"), out_png)

    assert out_png.exists()
    with Image.open(io.BytesIO(out_png.read_bytes())) as hm:
        assert hm.mode == "RGBA"
        assert hm.size == (200, 200)
    assert len(regions) == 1
    assert regions[0].name == "eyes"
    assert 0.0 <= regions[0].score <= 1.0
