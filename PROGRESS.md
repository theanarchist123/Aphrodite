# Aphrodite Implementation Progress

| Phase | Scope | Status | Verification |
|---|---|---|---|
| **0. Foundations** | Backend package structure, `settings.py`, `registry.py` lifespan, numeric confidences, audio label mapping verified (`0=Real, 1=Fake`), `Dockerfile` + `docker-compose.yml`, React + Vite + TS + Tailwind v4 + `tokens.css` + fonts + theme toggle + `Pearl` + `ContourPortrait` | Complete | `ruff` pass, `pytest` 2/2 pass, audio labels 9/10 verified, frontend `typecheck`/`lint`/`build` pass |
| **1. Contract & scan skeleton** | `ScanReport` schemas, SQLite + migrations, `/analyze` + SSE + worker, MSW fixtures, drop zone + live pipeline strip | Complete | `ruff` pass, `pytest` 5/5 pass, frontend `typecheck`/`lint`/`build` pass |
| **2. Image intelligence** | MediaPipe faces & crops, Grad-CAM RGBA + regions, EXIF forensics, HeatmapViewer + ProvenanceTrail | Complete | `ruff` pass, `pytest` 9/9 pass, frontend `typecheck`/`lint`/`build` pass |
| **3. Voice intelligence** | Sliding-window audio, `faster-whisper`, `scam_patterns.yaml`, Waveform + synced Transcript + PressureSignature | Complete | `ruff` pass, `pytest` 13/13 pass, frontend `typecheck`/`lint`/`build` pass |
| **4. Video** | Frame sampling + ffmpeg audio, batched scoring, cached frame CAM, Filmstrip + AgreementGrid | Complete | `ruff` pass, `pytest` 15/15 pass, frontend `typecheck`/`lint`/`build` pass |
| **5. Fusion & LLM** | `risk_scorer.py`, Groq/Gemini/OpenRouter chain + template fallback, VerdictText citations + Playbook `PATCH` | Complete | `ruff` pass, `pytest` 24/24 pass, frontend `typecheck`/`lint`/`build` pass |
| **6. History & Observatory** | `/history` cursor pagination/search/filters, `/history/stats`, retention task, Observatory charts | Complete | `ruff` pass, `pytest` 25/25 pass, frontend `typecheck`/`lint`/`build` pass |
| **7. URL ingest** | `/ingest/preview` + URL `/analyze` with SSRF guards, preview card | Complete | `ruff` pass, `pytest` 34/34 pass, frontend `typecheck`/`lint`/`build` pass |
| **8. Polish & ship** | Route code-splitting, 404 page, `SOURCES.md`, Vitest suite, real-model smoke test, GitHub CI, `README.md` | Complete | `ruff` pass, `pytest` 35/35 pass (incl. real models), frontend `typecheck`/`lint`/`vitest` (3/3)/`build` pass |
