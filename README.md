<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
  <img src="docs/assets/hero-light.svg" alt="Aphrodite: proof-based remote hiring. Hire the person you interviewed." width="100%">
</picture>

<br><br>

![Python](https://img.shields.io/badge/Python-3.11-5B3FBF?style=flat-square&labelColor=17132A)
![FastAPI](https://img.shields.io/badge/FastAPI-backend-5B3FBF?style=flat-square&labelColor=17132A)
![React](https://img.shields.io/badge/React_19-TypeScript-5B3FBF?style=flat-square&labelColor=17132A)
![Seals](https://img.shields.io/badge/Seals-Ed25519-9A7420?style=flat-square&labelColor=17132A)
![License](https://img.shields.io/badge/License-MIT-5B3FBF?style=flat-square&labelColor=17132A)

**[The idea](#-the-idea)** &nbsp;·&nbsp; **[Four proofs](#-four-proofs)** &nbsp;·&nbsp; **[The journey](#-the-journey)** &nbsp;·&nbsp; **[Surfaces](#-three-surfaces-one-lab)** &nbsp;·&nbsp; **[Engine](#-under-the-pearl)** &nbsp;·&nbsp; **[Run it](#-run-it)** &nbsp;·&nbsp; **[Limits](#-what-it-cannot-do)**

</div>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg"><img src="docs/assets/divider-light.svg" alt="" width="100%"></picture>

## ◐ The idea

Remote hiring has a trust gap. Someone else can sit the interview, a different person can show up on day one, and candidates get fake recruiters and forged offer letters.

Most tools answer with a detector score. Aphrodite asks a different question:

<div align="center">

### ~~“Does this candidate look fake?”~~
### *“What has been proven, and what is still open?”*

</div>

<br>

<table>
<tr>
<td width="33%" valign="top">

#### Sensors raise doubts
Deepfake detectors, face matching and voice matching can open a **doubt**. They never reject anyone, and nobody gets an AI hiring score.

</td>
<td width="33%" valign="top">

#### Every doubt has a way out
The candidate sees the reason in plain words and gets a fair route to clear it: a fresh recording, a live call or an explanation.

</td>
<td width="33%" valign="top">

#### Proof runs both ways
Employers verify candidates. Candidates **verify employers**, with signed invitations and offers that anyone can check.

</td>
</tr>
</table>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg"><img src="docs/assets/divider-light.svg" alt="" width="100%"></picture>

## ◐ Four proofs

Every candidate carries one mark everywhere in the product: a row of four pearls. The employer and the candidate see the same one.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/pillars-dark.svg">
  <img src="docs/assets/pillars-light.svg" alt="Presence: is a live person here now. Identity: is it the same person throughout. Ability: can they back up the claims. Handover: did the hire actually join." width="100%">
</picture>

### A doubt is not a verdict

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/states-dark.svg">
  <img src="docs/assets/states-light.svg" alt="Proof states: Open, Proven, In doubt, Resolved with a gold seam, Unresolved and Waived" width="100%">
</picture>

> [!NOTE]
> **Why the gold seam?** In *kintsugi*, a repaired crack is filled with gold instead of hidden. A candidate who clears a doubt should never look worse than one who never had one. And **Unresolved** is grey, not red: it means *not established*, not *guilty*.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Raised: sensor or person
    Raised --> ChallengeSent: fair route offered
    ChallengeSent --> Responded: candidate answers
    Responded --> UnderReview: a person reviews
    UnderReview --> Resolved: gold seam
    UnderReview --> Unresolved: reason required
    Raised --> Dismissed: sensor was wrong
    Resolved --> [*]
    Unresolved --> [*]
    Dismissed --> [*]
```

While any proof is **In doubt** or **Unresolved**, the system refuses to record a *Hire* decision.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg"><img src="docs/assets/divider-light.svg" alt="" width="100%"></picture>

## ◐ The journey

From invitation to joining day, in one system.

```mermaid
flowchart LR
    A([Role and<br/>Proof Recipe]) --> B([Signed<br/>invitation])
    B --> C([Seal check<br/>and consent])
    C --> D([Proof<br/>Room])
    D --> E([Claim Map and<br/>interviews])
    E --> F{Open<br/>doubts?}
    F -- yes --> G([Doubt Desk and<br/>Challenge Room])
    G --> F
    F -- no --> H([Sealed<br/>Reveal])
    H --> I([Signed<br/>offer])
    I --> J([Day One<br/>Gate])
    J --> K([Closed, then<br/>deleted in 30 days])
```

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg"><img src="docs/assets/divider-light.svg" alt="" width="100%"></picture>

## ◐ Three surfaces, one lab

Each page has its own signature visual, in two themes: **Abyss** (dark) and **Marble** (light). They share three typefaces: Bodoni Moda, Instrument Sans and IBM Plex Mono.

| Surface | Route | For | What happens there |
|:--|:--|:--|:--|
| 🏛 **Public** | `/` · `/seal` · `/charter/:workspace` | Anyone | Verify an invitation or offer, read an employer's hiring charter |
| 🖋 **Studio** | `/studio/*` | Hiring team | Design roles, review evidence, settle doubts, decide, send offers |
| 🐚 **Passage** | `/p/:token/*` | Candidate | One calm link, no password: consent, prove, challenge, accept |
| 🔬 **Detection Lab** | `/lab` | Anyone curious | Run the sensors on an image, audio clip or video |

<details open>
<summary><b>🏛 &nbsp;Public: trust before anything else</b></summary>
<br>

| Page | Signature | The experience |
|:--|:--|:--|
| Landing | **The Two Halves** | Employer and candidate halves close into one pearl |
| Seal Check | **The Pressed Seal** | Genuine seals press down, altered ones crack, withdrawn ones turn matte. Lookalike domains get a warning |
| Hiring Charter | **The Charter Scroll** | What is recorded, why, and when it is deleted, in plain words |

</details>

<details>
<summary><b>🖋 &nbsp;Studio: where people decide</b></summary>
<br>

| Page | Signature | The experience |
|:--|:--|:--|
| Today | **Day Dial & Docket** | The day as an arc, with only the items that need a human |
| Role Atlas | **The Recipe Glyph** | Four quadrants show how strict each role's proofs are |
| Recipe Composer | **The Burden Meter** | Shows how much time you are asking of candidates |
| Pipeline | **The River** | Candidates are pearls flowing through stages, so stuck ones stand out |
| Candidate file | **The Four Pillars** | Evidence stacks as stones in four columns, and doubts show as cracks |
| Claim Map | **Marginalia** | Résumé claims connect to margin notes. AI suggests, a recruiter approves |
| Exhibit viewer | **The Exhibit Card** | Each piece of evidence framed like a museum piece |
| Doubt Desk | **The Resolution Path** | Raised → Challenge → Response → Review → Outcome, with each sensor's dismissal record |
| Prompter | **The Depth Ladder** | Three rungs of follow-ups record *how deep* an answer went |
| Decision Room | **The Sealed Reveal** | Ratings stay sealed, then open together so nobody anchors the rest |
| Offer Composer | **The Signed Letter** | An offer with a verifiable seal and QR code |
| Day One | **The Gate** | The doors open when the person joining matches the person hired |
| Insights | **Delta · Sensor Report Card · Fairness Lens** | Sensors are graded on outcomes. Groups under 20 cases stay hidden |

</details>

<details>
<summary><b>🐚 &nbsp;Passage: the candidate's side</b></summary>
<br>

| Page | Signature | The experience |
|:--|:--|:--|
| Invitation | **Seal First** | The employer proves itself before asking for anything |
| Journey | **The Path of Pearls** | Where you are, what is proven and what comes next |
| Proof Room | **Tuning → Anchor → Presence → Screening → Sealed** | One task per screen. **The Ink Bar** blacks out Aadhaar digits |
| Challenge Room | **Three Doors** | Choose how to clear a doubt, with the effort shown up front |
| Offer | **Verify this offer** | One tap to check it is genuine |
| Your Data | **The Inventory** | See what is stored, export it as a ZIP, or request deletion within 24 hours |

</details>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg"><img src="docs/assets/divider-light.svg" alt="" width="100%"></picture>

## ◐ Under the pearl

### The sensors

| Sensor | Powered by | What it looks for |
|:--|:--|:--|
| **Two Visual Examiners** | EfficientNetV2-L and [`ai-image-detector-deploy`](https://huggingface.co/haywoodsloan/ai-image-detector-deploy) | GAN-era deepfake faces and modern AI-generated images. Either one can flag |
| **Attention map** | Grad-CAM and MediaPipe FaceLandmarker | Where the EfficientNet model looked when it flagged |
| **Voice** | Wav2Vec2, in 4-second sliding windows | Synthetic speech |
| **Transcript** | faster-whisper, running locally | Spoken phrase checks and scam pressure patterns |
| **Identity match** | Face and voice embeddings with quality gates | Same person across stages, and repeats across cases |
| **Provenance** | EXIF and PNG metadata | Editing and AI-generator traces |

The Detection Lab combines these into a repeatable `0–100` risk score. A language model writes the explanation, trying **Groq → Gemini → OpenRouter**, with a built-in template if none is available, so **no API key is required**. It explains the score but doesn't set it.

### Architecture

```mermaid
flowchart TB
    subgraph Web["React 19 · TypeScript · Tailwind v4"]
        P[Public]
        S[Studio]
        C[Passage]
        L[Detection Lab]
    end
    subgraph API["FastAPI"]
        T[Roles, cases,<br/>interviews, offers]
        PR[Proof and<br/>doubt engines]
        SE[Ed25519<br/>seals]
        RT[Retention<br/>worker]
        SN[Sensor<br/>pipeline]
    end
    DB[(SQLite)]
    FS[(Local media)]
    LLM[Optional LLM<br/>providers]

    Web --> API
    T --> DB
    PR --> SN
    SE --> DB
    RT --> DB
    RT --> FS
    SN --> FS
    SN -. explanations .-> LLM
```

### Trust, built into the code

| | Guard | How it works |
|:--:|:--|:--|
| ▮ | **Ink Bar masking** | Aadhaar images are processed in memory. OCR and a Verhoeff checksum find the number, black bars cover it and the QR code, and the candidate confirms the preview. Only the masked copy and last 4 digits are saved |
| ◈ | **Signed seals** | Invitations and offers are signed with Ed25519. The signed payload holds no personal data, so a seal can be checked after the case is deleted |
| ◉ | **Sealed ratings** | The API withholds ratings in the Decision Room until they are revealed |
| ⌛ | **Delete by default** | Closed cases are scheduled for deletion after 30 days. For long notice periods, the **Day One Capsule** removes interviews, ratings, claims and the résumé early |
| ⚿ | **Access control** | Passwordless sign-in, workspace roles, an audit log, and rate limits on sign-in and Seal Check |
| ⛨ | **Safe URL ingest** | The Lab checks DNS and IP addresses before fetching remote media (SSRF protection) |

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg"><img src="docs/assets/divider-light.svg" alt="" width="100%"></picture>

## ◐ Run it

### Before you start: model weights

The large weights aren't stored in Git. Place them here:

| Path | Size | Source |
|:--|--:|:--|
| `backend/models/image_model/EfficientnetV2_model.pth` | 474 MB | Your backup or shared storage |
| `backend/models/audio_model/model.safetensors` | 378 MB | Your backup or shared storage |
| `backend/models/synthetic_model/` | 780 MB | `python scripts/download_models.py`, run from `backend/` (Apache-2.0) |

### Option A: Docker

```bash
cp .env.example .env
docker compose up --build
```

| | |
|:--|:--|
| App | http://localhost:3000 |
| API docs | http://localhost:8000/docs |

### Option B: Local development

Needs Python 3.11 or 3.12, Node 22, [uv](https://docs.astral.sh/uv/) and FFmpeg. Commands are shown for Windows. On macOS or Linux, use `.venv/bin/` instead of `.venv\Scripts\`.

```bash
cp .env.example .env

# Terminal 1: API on :8000
cd backend
uv sync
.venv\Scripts\python scripts\download_models.py
.venv\Scripts\uvicorn app.main:app --reload --port 8000

# Terminal 2: web on :5173
cd frontend
npm install
npm run dev
```

### Your first five minutes

1. Open the landing page and choose **Try the sample workspace** to tour Studio as the fictional *Northwind Labs*.
2. To use real flows, open `/studio/signin`. Without SMTP settings, sign-in emails go to a local dev inbox, so you don't need a mail server.
3. Open `/lab` and drop in an image, audio clip or video to see the sensors work.

<details>
<summary><b>⚙️ &nbsp;Configuration</b></summary>
<br>

| Variable | Purpose |
|:--|:--|
| `DEVICE` | `cpu` by default |
| `WHISPER_MODEL` | Transcription model size |
| `GROQ_API_KEY` · `GEMINI_API_KEY` · `OPENROUTER_API_KEY` | Optional explanation providers |
| `SIGNING_MASTER_KEY` | Protects workspace signing keys. Set your own for any shared environment |
| `SMTP_HOST` · `SMTP_PORT` · `SMTP_USER` · `SMTP_PASSWORD` · `SMTP_FROM` | Real email delivery |
| `RETAIN_DAYS` | Retention for Detection Lab scans |
| `CORS_ORIGINS` | Allowed web origins |

Sensor and matching thresholds are in [`backend/config.yaml`](backend/config.yaml).

</details>

<details>
<summary><b>🧪 &nbsp;Tests and lint</b></summary>
<br>

```bash
# Backend, from backend/
.venv\Scripts\ruff check app tests
.venv\Scripts\pytest -m "not slow" -v
.venv\Scripts\pytest -m slow -v          # loads the real models

# Frontend, from frontend/
npm run typecheck && npm run lint && npm test && npm run build
```

</details>

<details>
<summary><b>🎯 &nbsp;Threshold calibration</b></summary>
<br>

The study design uses 20 consenting volunteers: 14 to tune the thresholds and 6 held out to check them. The full protocol is in [MASTER_PLAN.md](MASTER_PLAN.md#142-calibration-study-p7-20-volunteers).

```bash
cd backend
.venv\Scripts\python scripts\calibrate_hiring.py --manifest path\to\pairs.csv --split-volunteers
```

Until real recordings have been collected and analysed, treat the matching thresholds as **provisional**.

</details>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg"><img src="docs/assets/divider-light.svg" alt="" width="100%"></picture>

## ◐ What it cannot do

A product about proof should be honest about its own.

> [!IMPORTANT]
> **Aphrodite is a working project, not a certified identity or hiring service.**

- **Detector scores are likelihoods, not facts.** They can miss fakes and flag real media. No accuracy is claimed.
- **Heatmaps show model attention,** not evidence of tampering.
- **“Proven” means the agreed checks passed.** It doesn't mean certainty. A virtual camera or real-time face swap may get through.
- **ID cards aren't verified with their issuer** (UIDAI or the Income Tax Department).
- **Automatic masking depends on OCR.** Glare, blur or unusual layouts can defeat it, so check the masked preview carefully.
- **Fairness hasn't been established.** Compare outcomes across groups and keep human review in place.
- **Get legal review before real use,** especially for Aadhaar handling, biometrics, consent and data protection law.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg"><img src="docs/assets/divider-light.svg" alt="" width="100%"></picture>

## ◐ Inside the repository

```text
Aphrodite/
├── backend/
│   ├── app/
│   │   ├── studio/        proofs, doubts, seals, retention, sign-in
│   │   ├── hiring/        matching, embeddings, consent, ID masking
│   │   ├── detectors/     visual and audio examiners
│   │   ├── forensics/     provenance and evidence analysis
│   │   ├── pipeline/      scan orchestration
│   │   ├── llm/           explanation chain with template fallback
│   │   └── api/           FastAPI routes
│   ├── scripts/           model download, calibration
│   └── tests/
├── frontend/src/
│   ├── routes/            public · studio · passage · lab pages
│   └── components/        proof glyphs, seals, evidence viewers
├── design/                the original visual direction
└── MASTER_PLAN.md         product definition and full specification
```

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/divider-dark.svg"><img src="docs/assets/divider-light.svg" alt="" width="100%"></picture>

<div align="center">

### Hire the person you interviewed.

Released under the [MIT License](LICENSE).

<sub>Sensors raise doubts. People make decisions.</sub>

</div>
