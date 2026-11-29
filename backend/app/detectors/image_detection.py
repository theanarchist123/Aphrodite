from pathlib import Path
from typing import Any

import torch
import torch.nn as nn
from PIL import Image, ImageOps
from timm import create_model
from torchvision import transforms


class EfficientNetV2(nn.Module):
    def __init__(self, num_classes: int = 1, dropout_rate: float = 0.3, pretrained: bool = False):
        super().__init__()
        self.base_model = create_model(
            "tf_efficientnetv2_l", pretrained=pretrained, num_classes=0
        )
        num_features = self.base_model.num_features
        self.classifier = nn.Sequential(
            nn.AdaptiveAvgPool2d(1),
            nn.Flatten(),
            nn.Linear(num_features, 512),
            nn.SiLU(),
            nn.BatchNorm1d(512),
            nn.Dropout(dropout_rate),
            nn.Linear(512, num_classes),
        )
        self.freeze_layers()

    def freeze_layers(self) -> None:
        for param in self.base_model.parameters():
            param.requires_grad = False
        for param in list(self.base_model.parameters())[-30:]:
            param.requires_grad = True

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        features = self.base_model.forward_features(x)
        out = self.classifier(features)
        if out.dim() == 2 and out.size(1) == 1:
            out = out.squeeze(1)
        return out


IMAGE_TRANSFORM = transforms.Compose(
    [
        transforms.Resize((224, 224)),
        transforms.ToTensor(),
        transforms.Normalize([0.5, 0.5, 0.5], [0.5, 0.5, 0.5]),
    ]
)


def preprocess_pil_image(img: Image.Image) -> torch.Tensor:
    fixed = ImageOps.exif_transpose(img).convert("RGB")
    return IMAGE_TRANSFORM(fixed)


def score_image_batch(
    model: nn.Module,
    images: list[Image.Image],
    device: torch.device,
) -> list[float]:
    if not images:
        return []
    tensors = torch.stack([preprocess_pil_image(im) for im in images]).to(device)
    model.eval()
    with torch.no_grad():
        logits = model(tensors)
        probs = torch.sigmoid(logits).detach().cpu().reshape(-1).tolist()
    return [float(p) for p in probs]


def detect_image_deepfake(
    image_path: str | Path,
    model: nn.Module,
    device: torch.device,
) -> dict[str, Any]:
    with Image.open(image_path) as img:
        prob_fake = score_image_batch(model, [img], device)[0]
    prediction = "Fake" if prob_fake >= 0.5 else "Real"
    confidence = prob_fake if prediction == "Fake" else 1.0 - prob_fake
    return {
        "prediction": prediction,
        "fake_probability": round(prob_fake, 6),
        "confidence_score": round(confidence, 6),
        "confidence": f"{confidence * 100:.2f}%",
    }
