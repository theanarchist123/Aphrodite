FROM python:3.11-slim

WORKDIR /app

# Install system dependencies (ffmpeg + ffprobe, libgl1/glib for OpenCV & MediaPipe)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libegl1 \
    libgles2 \
    libglib2.0-0 \
    libgl1 \
    libsm6 \
    libxext6 \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install CPU PyTorch wheels first, then backend package dependencies
COPY backend/pyproject.toml ./
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu \
       torch torchvision torchaudio \
    && pip install --no-cache-dir \
       aiosqlite av cryptography exifread fastapi faster-whisper filetype fpdf2 google-genai \
       grad-cam httpx imageio-ffmpeg mediapipe "numpy<2.3" "opencv-python-headless>=4.11.0.86,<5.0" \
       onnxruntime pillow pyclipper pydantic pydantic-settings pypdf python-docx python-dotenv python-multipart \
       python-ulid pyyaml shapely six soundfile speechbrain sse-starlette starlette timm transformers \
       "uvicorn[standard]" \
    && pip install --no-cache-dir --no-deps facenet-pytorch rapidocr-onnxruntime

COPY backend/app ./app
COPY backend/config.yaml ./config.yaml
COPY backend/scam_patterns.yaml ./scam_patterns.yaml

RUN mkdir -p /app/data /app/models

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD curl -f http://localhost:8000/ || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
