# Aphrodite — Multimodal Deepfake Intelligence Platform

**Aphrodite** examines images, audio clips, and video files to turn deepfake detection scores into an evidence-backed forensic case report.

> Model outputs are **probabilistic likelihoods**, not certainty. Grad-CAM overlays reflect **model attention**, not proof.

---

## Key Capabilities

- **Visual Forensics (`EfficientNetV2-L` + MediaPipe FaceLandmarker):** Locates the primary face, detects synthetic likelihood across full images or sampled video key frames (`top-third mean`), generates RGBA thermal **Grad-CAM** overlays + landmark region attention scores, and inspects **EXIF / AI PNG chunks**.
- **Vocal & Linguistic Intelligence (`Wav2Vec2` + `faster-whisper`):** Scores audio in 4s sliding windows (2s hop, silence-gated), transcribes speech locally with Whisper, and flags social-engineering scam pressure patterns (`urgency`, `payment`, `secrecy`, `credential`, `reward`, `authority`).
- **Deterministic Risk Fusion & Free LLM Verdict Chain:** Computes repeatable `0–100` risk scores and `LOW / MEDIUM / HIGH / CRITICAL` tiers, cross-modal agreement (`both_real`, `face_only`, `voice_only`, `both_fake`), and generates evidence-cited summaries and actionable playbooks via free LLMs (**Groq → Gemini → OpenRouter → deterministic template fallback**).
- **Archive, Observatory & SSRF-Safe URL Ingest:** Persistent SQLite case history (`APH-XXXX`), specimen wall, telemetry analytics, and DNS/IP-validated remote media fetch (`POST /ingest/preview`, `POST /analyze`).

---

## Quickstart (Local Dev)

### 1. Environment
```bash
cp .env.example .env
# Optional: add GROQ_API_KEY, GEMINI_API_KEY, or OPENROUTER_API_KEY (template fallback always works without keys)
```

### Model weights
The large weight files are not stored in this repository. A fresh clone needs them at these paths:

| File | Size | How to get it |
|---|---|---|
| `backend/models/image_model/EfficientnetV2_model.pth` | 474 MB | Copy it from your own backup or shared storage |
| `backend/models/audio_model/model.safetensors` | 378 MB | Copy it from your own backup or shared storage |
| `backend/models/synthetic_model/` | 780 MB | `python scripts/download_models.py` (see below) |

### 2. Backend (`http://localhost:8000`)
```bash
cd backend
.venv\Scripts\python scripts\download_models.py   # once: AI-image detector, about 780 MB (Apache-2.0)
.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

Images are checked by **two visual examiners**: the EfficientNetV2 deepfake model (GAN-era faces) and [`haywoodsloan/ai-image-detector-deploy`](https://huggingface.co/haywoodsloan/ai-image-detector-deploy) (modern AI-generated images). Either one can flag a file. Both score the full frame, and a heatmap is shown only when the EfficientNet model flags. The second model's flag line is set in `backend/config.yaml` (`synthetic_detector.threshold`). Docker uses the same files through the `backend/models` volume, so run the download before `docker compose up`.

### 3. Frontend (`http://localhost:5173`)
```bash
cd frontend
npm install
npm run dev
```

### 4. Docker Compose
```bash
docker compose up --build
```
- Frontend: `http://localhost:3000`
- Backend API + Swagger Docs: `http://localhost:8000/docs`

---

## Verification

- **Backend fast tests & lint:**
  ```bash
  cd backend
  .venv\Scripts\ruff check app tests
  .venv\Scripts\pytest -m "not slow" -v
  ```
- **Real model smoke test:**
  ```bash
  cd backend
  .venv\Scripts\pytest -m slow -v
  ```
- **Frontend checks:**
  ```bash
  cd frontend
  npm run typecheck && npm run lint && npm test && npm run build
  ```

---

## Proof-Based Remote Hiring Studio & Passage

Aphrodite operates across three dedicated surfaces while preserving **Detection Lab** at `/lab`:

- **Public (`/`, `/seal`, `/charter/:workspace`):** Ed25519 **Seal Check** verification for invitations & signed offer letters, lookalike domain notices, and each employer's fixed 30-day Privacy Charter.
- **Employer Studio (`/studio/*`):** Passwordless magic-link auth, RBAC workspaces, Role Atlas & Recipe Composer (`Burden Meter`), Pipeline River, **The Four Pillars Ledger**, AI-assisted untrusted **Claim Map** (`Marginalia`), **Depth Ladder Prompter** with sealed ratings, **Doubt Desk** (`Resolution Path` + 90-day sensor dismissal rates + kintsugi seam), **Decision Room** (`Sealed Reveal`, open-doubt Hire lock), **Offer Composer** (`<= 120` day cap), **Handover Gate** (`Day One`), and **Insights** (`< 20` case Fairness Lens suppression).
- **Candidate Passage (`/p/:token/*`):** Pressed employer seal, **Proof Room** quiet capture (in-memory Aadhaar first-8-digit + QR Ink Bar masking, PAN card option, random presence phrases), **Path of Pearls**, **Challenge Room** (`Three Doors`), **Offer View**, and **Your Data** (`ZIP export`, 24h erasure).
- **Retention & Day One Capsule:** Personal files & case rows auto-delete 30 days after case close (acceptances >30d ahead slim down to Day One Capsule: masked ID, anchor face vector, signed offer & seal).

### Guardrails & Calibration
1. **Humans decide:** Sensors surface doubts only — hiring is locked while any proof is `in_doubt` and Aphrodite never scores candidates.
2. **In-memory Aadhaar masking:** Verhoeff checksum + RapidOCR + QR detection mask digits strictly in RAM and verify clear before writing only the masked copy + last 4 digits.
3. **Threshold calibration (14/6 volunteer split):**
   ```bash
   cd backend
   .venv\Scripts\python scripts/calibrate_hiring.py --manifest tests/fixtures/sample_pairs.csv --split-volunteers
   ```
