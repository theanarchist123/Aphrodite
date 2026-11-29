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

## Hiring Integrity & Calibration

Aphrodite extends its multimodal pipeline across hiring rounds (`/hiring`) while strictly adhering to four guardrails:
1. **Humans decide:** Aphrodite surfaces `"match"`, `"needs review"`, and `"no match"` signals only — never automatic rejection.
2. **Consent before processing:** Stage uploads return `403 consent_required` until consent notice/signed form is recorded (and block immediately if withdrawn).
3. **Quality-gated fairness:** Poor video/audio quality (`blur`, `too_small`, `off_angle`, `< 10s` candidate speech) routes to `review`, never `mismatch`.
4. **Threshold calibration:** Audit false-match and per-subgroup false-mismatch rates with:
   ```bash
   cd backend
   .venv\Scripts\python scripts/calibrate_hiring.py --manifest tests/fixtures/sample_pairs.csv
   ```
