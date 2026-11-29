# Aphrodite — Multimodal Deepfake Intelligence Platform

## Problem Statement

**The rise of AI-generated synthetic media — deepfake images, cloned voices, and manipulated videos — has created a critical trust crisis across digital communication.** From identity fraud in KYC/onboarding to misinformation campaigns, voice-phishing scams, and fabricated evidence, deepfakes now threaten individuals, organizations, and institutions at scale.

Existing deepfake detection tools suffer from three fundamental limitations:
1. **Single-modality analysis** — they check only images *or* only audio, missing cross-modal manipulation (e.g., real face + cloned voice)
2. **Binary verdict only** — they output "Real/Fake" with a confidence % but provide no *explainability*, no forensic evidence, and no actionable next steps
3. **No context or intelligence** — they don't extract metadata, transcribe speech, detect scam patterns, or generate investigation reports

**Aphrodite solves this by combining pre-trained deepfake detection AI models with forensic intelligence, speech analysis, and LLM-powered reporting to transform raw detection into actionable insight.**

---

## Our Solution

**Aphrodite** is a multimodal deepfake intelligence API that accepts images, audio clips, and video files, then returns not just a Real/Fake verdict but a **complete forensic analysis report** including:

- Multi-modal detection verdicts (image + audio analyzed independently and cross-correlated)
- Visual explainability via Grad-CAM heatmaps showing *where* the model detected manipulation
- EXIF/metadata forensic extraction revealing editing software, timestamps, GPS, and camera info
- Audio transcription with scam keyword flagging
- LLM-generated forensic verdict with reasoning, risk tier, and recommended actions
- Persistent scan history with analytics dashboard data

> **In one sentence:** Upload any media → get a full forensic intelligence report, not just "Fake 94%."

---

## Features

### Core Detection (Existing Models — Already Built)
| Feature | Description | Model |
|---------|-------------|-------|
| 🖼️ Image Deepfake Detection | Classifies face images as Real/Fake | EfficientNetV2-L (pre-trained, 474MB) |
| 🎙️ Audio Deepfake Detection | Classifies audio clips as Real/Fake | Wav2Vec2 fine-tuned (pre-trained, 378MB) |

### Extended Intelligence (What We're Building)

| # | Feature | Description |
|---|---------|-------------|
| 1 | **🎥 Video Analysis Pipeline** | Accept video files → extract key frames with OpenCV → extract audio track with FFmpeg → run both detectors → fuse results into unified verdict |
| 2 | **🔥 Grad-CAM Heatmap Generation** | Overlay manipulation heatmaps on detected-fake images showing which regions triggered the model (eyes, hairline, jaw, etc.) |
| 3 | **🔍 EXIF & Metadata Forensics** | Extract and analyze EXIF data (editing software like Photoshop/Remini, creation timestamps, GPS coordinates, camera model) to flag inconsistencies |
| 4 | **📝 Audio Transcription** | Transcribe audio/video speech using `faster-whisper` (free, local, no API key) |
| 5 | **🚨 Scam Pattern Detection** | Flag known social-engineering phrases in transcripts ("verify your account", "send money", "OTP", "you've won") with configurable keyword dictionaries |
| 6 | **🤖 LLM Forensic Verdict** | Send all evidence (detection results, EXIF anomalies, transcript, heatmap findings) to a free LLM to generate a human-readable forensic report with reasoning |
| 7 | **⚠️ Risk Tier Classification** | Categorize each scan into risk tiers: `LOW` / `MEDIUM` / `HIGH` / `CRITICAL` based on fused multi-modal signals |
| 8 | **📋 Action Playbook** | Generate context-specific recommended actions (e.g., "Block account pending manual review", "Report to platform", "Preserve evidence chain") |
| 9 | **💾 Scan History & Analytics** | SQLite-backed persistent storage of all scans with metadata, verdicts, and reports — queryable via API for dashboard analytics |
| 10 | **🔗 URL Media Ingestion** | Accept direct media URLs (image URLs, audio URLs) alongside file uploads |

---

## Architecture

```mermaid
flowchart TD
    subgraph Client["Frontend (User Builds)"]
        UI["React / Next.js App"]
    end

    subgraph API["Aphrodite Backend — FastAPI"]
        Router["API Router"]
        
        subgraph Detection["Detection Layer"]
            ImgDet["Image Detector\nEfficientNetV2-L"]
            AudDet["Audio Detector\nWav2Vec2"]
            VidPipe["Video Pipeline\nOpenCV + FFmpeg"]
        end
        
        subgraph Forensics["Forensic Intelligence Layer"]
            GradCAM["Grad-CAM\nHeatmap Generator"]
            EXIF["EXIF/Metadata\nExtractor"]
            Whisper["faster-whisper\nTranscriber"]
            ScamDet["Scam Pattern\nKeyword Engine"]
        end
        
        subgraph Intelligence["AI Intelligence Layer"]
            Fuser["Multi-Modal\nRisk Fuser"]
            LLM["LLM Forensic\nReport Generator"]
        end
        
        subgraph Storage["Persistence Layer"]
            DB["SQLite\nScan History"]
        end
    end

    subgraph External["Free LLM Providers"]
        Groq["Groq API\nLlama 3.3 70B"]
        Gemini["Google Gemini\n2.0 Flash"]
    end

    UI -->|"POST /analyze"| Router
    Router --> VidPipe
    Router --> ImgDet
    Router --> AudDet
    VidPipe -->|"frames"| ImgDet
    VidPipe -->|"audio track"| AudDet
    ImgDet --> GradCAM
    ImgDet --> EXIF
    AudDet --> Whisper
    Whisper --> ScamDet
    GradCAM --> Fuser
    EXIF --> Fuser
    ScamDet --> Fuser
    ImgDet --> Fuser
    AudDet --> Fuser
    Fuser --> LLM
    Fuser -->|"risk tier"| DB
    LLM -->|"forensic report"| DB
    LLM -.->|"API call"| Groq
    LLM -.->|"fallback"| Gemini
    DB -->|"response"| Router
```

---

## Tech Stack

### Backend Core
| Component | Technology | Why |
|-----------|------------|-----|
| API Framework | **FastAPI** | Async, auto-docs (Swagger UI), fast, Python-native |
| Server | **Uvicorn** | ASGI server for FastAPI |
| Database | **SQLite** (via `aiosqlite`) | Zero-config, file-based, perfect for portfolio projects |
| Task Queue | **Background Tasks** (FastAPI built-in) | No Redis/Celery overhead for portfolio scope |

### AI/ML Models (Pre-trained — No Retraining Needed)
| Model | Library | Purpose | Size |
|-------|---------|---------|------|
| `tf_efficientnetv2_l` | `timm` + PyTorch | Image deepfake binary classifier | 474 MB |
| `Wav2Vec2ForSequenceClassification` | HuggingFace Transformers | Audio deepfake binary classifier | 378 MB |
| `faster-whisper` (small/medium) | CTranslate2 | Audio/video speech transcription | ~500 MB |

### Forensic & Media Processing
| Component | Library | Purpose |
|-----------|---------|---------|
| Video Frame Extraction | **OpenCV** (`cv2`) | Extract key frames from video at configurable FPS |
| Audio Track Extraction | **FFmpeg** (via `subprocess`) | Separate audio from video files |
| Grad-CAM Heatmaps | **pytorch-grad-cam** | Generate visual explainability overlays |
| EXIF Extraction | **Pillow** + **exifread** | Read image metadata and editing forensics |
| Scam Keywords | **Built-in Python** | Regex/dictionary-based phrase matching |

### Free LLM Integrations (Forensic Report Generation)

> [!IMPORTANT]
> All LLM providers below are **free tier** with generous token limits. No paid API keys required.

| Provider | Model | Free Tier Limits | Use Case |
|----------|-------|-----------------|----------|
| **Groq** (Primary) | Llama 3.3 70B | 6,000 tokens/min, 14,400 req/day | Forensic verdict & action playbook generation |
| **Google Gemini** (Fallback) | Gemini 2.0 Flash | 15 RPM, 1M token context, 1,500 req/day | Fallback + long-context analysis |
| **DeepSeek** (Backup) | DeepSeek-V3 (via OpenRouter) | 200 req/day free | Secondary fallback |

**LLM Fallback Chain:** Groq → Gemini → DeepSeek. If primary fails (rate limit), auto-switch to next.

### DevOps & Tooling
| Component | Technology |
|-----------|------------|
| Package Manager | **uv** (fast Python package manager) |
| Containerization | **Docker** + **docker-compose** |
| API Documentation | **Swagger UI** (auto-generated by FastAPI) |
| Environment | **python-dotenv** for API keys |

---

## API Endpoints (Planned)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/` | Health check |
| `POST` | `/image/detect` | Image-only deepfake detection (existing) |
| `POST` | `/audio/detect` | Audio-only deepfake detection (existing) |
| `POST` | `/analyze` | **Full multimodal analysis** — accepts image, audio, or video → returns complete forensic report |
| `GET` | `/analyze/{scan_id}` | Retrieve a past scan report by ID |
| `GET` | `/history` | List all past scans with filters (date range, risk tier, media type) |
| `GET` | `/history/stats` | Aggregate analytics (total scans, risk distribution, detection rates) |
| `GET` | `/heatmap/{scan_id}` | Retrieve Grad-CAM heatmap image for an image scan |

---

## Deliverables

| What | Who |
|------|-----|
| Backend API (FastAPI) with all endpoints above | **Us** |
| AI/ML models (pre-trained, no retraining) | **Already done** (from base repo) |
| Forensic intelligence pipeline | **Us** |
| LLM integration with fallback chain | **Us** |
| SQLite scan history & analytics API | **Us** |
| Docker configuration | **Us** |
| API documentation (Swagger) | **Auto-generated** |
| Frontend (React/Next.js) | **You (the user)** |

---

## Folder Structure (Target)

```
Aphrodite/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                 # FastAPI app + router
│   │   ├── config.py               # Configuration & paths
│   │   ├── image_detection.py      # EfficientNetV2 image detector
│   │   ├── audio_detection.py      # Wav2Vec2 audio detector
│   │   ├── video_pipeline.py       # [NEW] Video → frames + audio extraction
│   │   ├── gradcam.py              # [NEW] Grad-CAM heatmap generation
│   │   ├── exif_forensics.py       # [NEW] EXIF metadata extraction & analysis
│   │   ├── transcription.py        # [NEW] faster-whisper speech-to-text
│   │   ├── scam_detector.py        # [NEW] Keyword-based scam pattern detection
│   │   ├── llm_verdict.py          # [NEW] LLM forensic report generator (Groq/Gemini)
│   │   ├── risk_scorer.py          # [NEW] Multi-modal risk tier fuser
│   │   ├── database.py             # [NEW] SQLite scan history CRUD
│   │   └── schemas.py              # [NEW] Pydantic request/response models
│   ├── models/
│   │   ├── audio_model/            # Wav2Vec2 weights + config
│   │   └── image_model/            # EfficientNetV2 weights
│   ├── notebook/                   # Training notebooks (reference only)
│   ├── config.yaml
│   ├── requirements.txt
│   └── pyproject.toml
├── Dockerfile
├── docker-compose.yml
└── .env.example                    # [NEW] Template for API keys
```

---

## What Makes This Portfolio-Worthy

1. **Not just a classifier** — it's a full intelligence pipeline with explainability, forensics, and LLM reasoning
2. **Multi-modal fusion** — cross-correlating image + audio signals, not just running them separately
3. **Real-world problem** — deepfake detection is an active, high-demand domain (KYC, journalism, law enforcement)
4. **Production patterns** — proper API design, error handling, fallback chains, persistent storage, containerization
5. **Demonstrates breadth** — computer vision (EfficientNet), NLP/speech (Wav2Vec2, Whisper), LLM orchestration (Groq/Gemini), systems design (FastAPI + SQLite + Docker)
