import os
import uuid
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, Request, UploadFile

from app.detectors.audio_detection import predict_audio
from app.settings import get_settings

router = APIRouter(tags=["legacy"])


@router.post("/audio/detect")
async def audio_detect(request: Request, file: UploadFile = File(...)):
    settings = get_settings()
    registry = request.app.state.registry
    if registry.audio_model is None or registry.audio_processor is None:
        raise HTTPException(status_code=503, detail="Audio model is not loaded")

    if not file.filename or not file.filename.lower().endswith((".wav", ".mp3")):
        raise HTTPException(
            status_code=400,
            detail="Invalid audio file format. Please upload a WAV or MP3 file.",
        )

    ext = os.path.splitext(file.filename)[1]
    unique_filename = f"uploaded_{uuid.uuid4()}{ext}"
    file_path = Path(settings.test_data_dir) / unique_filename

    with file_path.open("wb") as f:
        f.write(await file.read())

    labels = settings.audio_labels
    result = predict_audio(
        audio_path=file_path,
        model=registry.audio_model,
        processor=registry.audio_processor,
        dest_dir=settings.test_data_dir,
        device=registry.device,
        real_index=int(labels.get("real_index", 0)),
        fake_index=int(labels.get("fake_index", 1)),
    )
    return {
        "prediction": result["prediction"],
        "confidence": result["confidence"],
        "confidence_score": result["confidence_score"],
        "fake_probability": result["fake_probability"],
        "saved_file_path": unique_filename,
    }


@router.post("/image/detect")
async def image_detect(request: Request, file: UploadFile = File(...)):
    settings = get_settings()
    registry = request.app.state.registry
    if registry.image_model is None:
        raise HTTPException(status_code=503, detail="Image model is not loaded")

    if not file.filename or not file.filename.lower().endswith((".png", ".jpg", ".jpeg")):
        raise HTTPException(
            status_code=400,
            detail="Invalid image file format. Please upload a PNG, JPG, or JPEG file.",
        )

    ext = os.path.splitext(file.filename)[1]
    unique_filename = f"image_{uuid.uuid4()}{ext}"
    file_path = Path(settings.test_data_dir) / unique_filename

    with file_path.open("wb") as f:
        f.write(await file.read())

    from app.detectors.image_detection import detect_image_deepfake

    result = detect_image_deepfake(
        image_path=file_path,
        model=registry.image_model,
        device=registry.device,
    )
    return {
        "prediction": result["prediction"],
        "confidence": result["confidence"],
        "confidence_score": result["confidence_score"],
        "fake_probability": result["fake_probability"],
        "saved_file_path": unique_filename,
    }
