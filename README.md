<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
  <img src="docs/assets/hero-light.svg" alt="Aphrodite: proof-based remote hiring. Hire the person you interviewed." width="100%">
</picture>

<br>

![Python](https://img.shields.io/badge/Python-3.11-5B3FBF?style=for-the-badge&labelColor=17132A)
![FastAPI](https://img.shields.io/badge/FastAPI-API-5B3FBF?style=for-the-badge&labelColor=17132A)
![React](https://img.shields.io/badge/React_19-UI-5B3FBF?style=for-the-badge&labelColor=17132A)
![Ed25519](https://img.shields.io/badge/Ed25519-signed_seals-9A7420?style=for-the-badge&labelColor=17132A)
![MIT](https://img.shields.io/badge/License-MIT-5B3FBF?style=for-the-badge&labelColor=17132A)

**[Idea](#the-idea)** · **[Proofs](#four-proofs)** · **[Journey](#the-journey)** · **[Features](#what-you-get)** · **[How it works](#how-it-works)** · **[Run it](#run-it)** · **[Limits](#honest-limits)**

</div>

**Deploying on Render Free?** Follow the [Supabase setup and migration guide](docs/supabase/README.md) to persist Studio accounts, invitations, progress and media across restarts.


<br>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/h01-dark.svg"><img src="docs/assets/h01-light.svg" alt="01 The idea" width="100%"></picture>

## The idea

Remote hiring has a trust gap. Someone else can sit the interview, a different person can turn up on day one, and candidates get fake recruiters and forged offer letters.

Most tools answer with a detector score. Aphrodite asks a different question:

<div align="center">

### ~~“Does this candidate look fake?”~~
### *“What has been proven, and what is still open?”*

</div>

<table>
<tr>
<td width="33%" valign="top">

**🔎 Sensors raise doubts**

Deepfake, face and voice checks can open a *doubt*. They never reject anyone, and nobody gets an AI hiring score.

</td>
<td width="33%" valign="top">

**🚪 Every doubt has a way out**

The candidate sees the reason in plain words and gets a fair route to clear it: re-record, a live call or an explanation.

</td>
<td width="33%" valign="top">

**🤝 Proof runs both ways**

Employers verify candidates. Candidates **verify employers**, through signed invitations and offers that anyone can check.

</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/kintsugi-dark.svg">
  <img src="docs/assets/kintsugi-light.svg" alt="A pearl cracks when a doubt is raised and heals with a gold seam once a person resolves it" width="100%">
</picture>

> [!NOTE]
> **Why gold?** In *kintsugi*, a repaired crack is filled with gold instead of hidden. A candidate who clears a doubt should never look worse than one who never had one. And **Unresolved** is shown in grey, not red: it means *not established*, not *guilty*.

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/h02-dark.svg"><img src="docs/assets/h02-light.svg" alt="02 Four proofs" width="100%"></picture>

## Four proofs

Every candidate carries the same mark everywhere in the product: a row of four pearls.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/pillars-dark.svg">
  <img src="docs/assets/pillars-light.svg" alt="Presence, Identity, Ability and Handover" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/states-dark.svg">
  <img src="docs/assets/states-light.svg" alt="Proof states: Open, Proven, In doubt, Resolved, Unresolved, Waived" width="100%">
</picture>

While any proof is **In doubt** or **Unresolved**, Aphrodite refuses to record a *Hire* decision.

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/h03-dark.svg"><img src="docs/assets/h03-light.svg" alt="03 The journey" width="100%"></picture>

## The journey

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/journey-dark.svg">
  <img src="docs/assets/journey-light.svg" alt="Invite, consent, proof room, interviews, doubt, decision, offer, Day One" width="100%">
</picture>

| | Step | What happens |
|:-:|:--|:--|
| **1** | **Invite** | The recruiter sets a role and its *Proof Recipe*. A **signed** invitation goes out |
| **2** | **Consent** | The candidate checks the employer's seal, reads what is recorded and agrees |
| **3** | **Proof Room** | ID card (Aadhaar or PAN), live selfie, spoken phrase and head turn |
| **4** | **Interviews** | Résumé claims become interview questions. Ratings stay sealed |
| **5** | **Doubt** | If a sensor raises one, the candidate chooses how to clear it. A person reviews |
| **6** | **Decision** | Ratings open together. A person decides, with reasons |
| **7** | **Offer** | A signed offer the candidate can verify |
| **8** | **Day One** | The person who joins is checked against the person who was hired |

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/h04-dark.svg"><img src="docs/assets/h04-light.svg" alt="04 What you get" width="100%"></picture>

## What you get

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/bento-dark.svg">
  <img src="docs/assets/bento-light.svg" alt="Seal Check, Proof Room, Doubt Desk, Sealed Reveal, Day One Gate, Delete by default" width="100%">
</picture>

| | Surface | Address | For |
|:-:|:--|:--|:--|
| 🏛 | **Public** | `/` · `/seal` · `/charter/:workspace` | Anyone |
| 🖋 | **Studio** | `/studio` | The hiring team |
| 🐚 | **Passage** | `/p/:token` | The candidate. One private link, no password |
| 🔬 | **Detection Lab** | `/lab` | Anyone who wants to try the sensors on an image, audio clip or video |

Every page has its own signature visual, in two themes: **Abyss** (dark) and **Marble** (light).

<details>
<summary><b>🖋 Studio pages</b></summary>
<br>

| Page | Signature | What it does |
|:--|:--|:--|
| Today | **Day Dial & Docket** | Shows only what needs a person today |
| Roles | **Recipe Glyph** | Four quadrants show how strict each role's proofs are |
| Recipe Composer | **Burden Meter** | Shows how much time you are asking of candidates |
| Pipeline | **The River** | Candidates flow through stages, so stuck ones stand out |
| Candidate file | **Four Pillars** | Evidence stacks up in four columns, with biometric match checks and doubts as cracks |
| Claim Map | **Marginalia** | Résumé claims link to notes. AI suggests, a recruiter approves |
| Doubt Desk | **Resolution Path** | Raised → Challenge → Response → Review → Outcome |
| Prompter | **Depth Ladder** | Three rungs of follow-up questions record how deep an answer went |
| Decision Room | **Sealed Reveal** | Ratings open together so nobody anchors the rest |
| Offer Composer | **Signed Letter** | An offer with a verifiable seal and QR code |
| Day One | **The Gate** | Opens when the person joining matches the person hired |
| Insights | **Delta · Report Card · Fairness Lens** | Sensors are graded on outcomes. Groups under 20 cases stay hidden |

</details>

<details>
<summary><b>🐚 Candidate pages</b></summary>
<br>

| Page | Signature | What it does |
|:--|:--|:--|
| Invitation | **Seal First** | The employer proves itself before asking for anything |
| Journey | **Path of Pearls** | Where you are, what is proven, what is next |
| Proof Room | **Ink Bar** | Aadhaar digits are blacked out in memory. The page checks the card looks like the one you chose, and matches the ID photo to your selfie |
| Challenge Room | **Three Doors** | Choose how to clear a doubt, with the effort shown up front |
| Your Data | **The Inventory** | See what is stored, download it or ask for deletion within 24 hours |

</details>

<details>
<summary><b>🔬 Detection Lab sensors</b></summary>
<br>

| Sensor | Powered by |
|:--|:--|
| Two visual examiners | EfficientNetV2-L and [`ai-image-detector-deploy`](https://huggingface.co/haywoodsloan/ai-image-detector-deploy). Either can flag |
| Attention map | Grad-CAM and MediaPipe |
| Voice | Wav2Vec2 in sliding windows |
| Transcript and scam patterns | faster-whisper, running locally |
| Identity match | Face and voice embeddings, with repeat-person search across cases |
| Provenance | EXIF and PNG metadata |

An AI model explains the result (Groq → Gemini → OpenRouter, with a built-in template if none is set). **No API key is required.**

</details>

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/h05-dark.svg"><img src="docs/assets/h05-light.svg" alt="05 How it works" width="100%"></picture>

## How it works

```mermaid
flowchart LR
    A["🖥 Web app<br/>React"] --> B["⚙️ API<br/>FastAPI"]
    B --> C[("Supabase<br/>or local SQLite")]
    B --> D["🧠 Local AI models<br/>faces, voices, speech"]
```

**The web app** is what people see. **The API** holds the rules: proofs, doubts, signed seals and the daily cleanup that deletes data on time. **The AI models** run on your own machine, so recordings aren't sent to outside services.

| | Built-in protection |
|:-:|:--|
| ✍️ | **Signed seals.** Invitations and offers are signed with Ed25519. They hold no personal data, so they can still be verified after the case is deleted |
| 🖤 | **Aadhaar masking.** The first 8 digits and QR code are covered in memory, and the candidate confirms the preview. Only the masked copy and last 4 digits are saved |
| 🔒 | **Sealed ratings.** The server withholds them until they are revealed |
| ⏳ | **Delete by default.** Cases are erased 30 days after they close |
| 🛡 | **Safe by design.** Passwordless sign-in, roles, an audit log, rate limits and SSRF-safe URL checks |

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/h06-dark.svg"><img src="docs/assets/h06-light.svg" alt="06 Run it" width="100%"></picture>

## Run it

### Step 1: Add the model files

The large model files aren't stored in Git. Put them here:

| File | Size |
|:--|--:|
| `backend/models/image_model/EfficientnetV2_model.pth` | 474 MB |
| `backend/models/audio_model/model.safetensors` | 378 MB |
| `backend/models/synthetic_model/` | 780 MB, downloaded by the command in Step 2 |

### Step 2: Start the app

<table>
<tr>
<td width="50%" valign="top">

**🐳 With Docker** *(simplest)*

```bash
cp .env.example .env
docker compose up --build
```

Open **http://localhost:3000**

</td>
<td width="50%" valign="top">

**💻 Without Docker**

```bash
cp .env.example .env

cd backend
uv sync
.venv\Scripts\python scripts\download_models.py
.venv\Scripts\uvicorn app.main:app --port 8000
```

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**

</td>
</tr>
</table>

> On macOS or Linux, use `.venv/bin/` instead of `.venv\Scripts\`.

### Step 3: Look around

1. Open the landing page and choose **Try the sample workspace**. It uses fictional data from *Northwind Labs*.
2. Try `/seal` to check a seal code, or `/lab` to scan an image.
3. For real sign-in, use `/studio/signin`. Without mail settings, sign-in emails appear in a local dev inbox.

<details>
<summary><b>⚙️ Settings (optional)</b></summary>
<br>

Everything lives in `.env`. The main ones:

| Setting | What it does |
|:--|:--|
| `GROQ_API_KEY` · `GEMINI_API_KEY` · `OPENROUTER_API_KEY` | Better written explanations |
| `SIGNING_MASTER_KEY` | Protects signing keys. Set your own if anyone else will use the app |
| `SMTP_HOST` · `SMTP_PORT` · `SMTP_USER` · `SMTP_PASSWORD` | Send real emails |

Matching thresholds are in [`backend/config.yaml`](backend/config.yaml).

</details>

<details>
<summary><b>🧪 Tests</b></summary>
<br>

```bash
# from backend/
.venv\Scripts\pytest -m "not slow"

# from frontend/
npm run typecheck && npm run lint && npm test
```

</details>

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/h07-dark.svg"><img src="docs/assets/h07-light.svg" alt="07 Honest limits" width="100%"></picture>

## Honest limits

> [!IMPORTANT]
> **Aphrodite is a working project, not a certified identity or hiring service.**

- 🎲 **Detector scores are likelihoods,** not facts. They can miss fakes and flag real media.
- 🔥 **Heatmaps show where the model looked,** not proof of tampering.
- 🎭 **“Proven” means the agreed checks passed,** not certainty. A virtual camera or live face swap may get through.
- 🪪 **ID cards aren't verified with their issuer.**
- 👁 **Aadhaar masking relies on text recognition.** Blur or glare can defeat it, so candidates must check the preview.
- ⚖️ **Fairness is not proven.** Matching thresholds are still provisional until real volunteer data is analysed.
- 📜 **Get legal advice** before real use, especially for Aadhaar, biometrics, consent and data protection.

<br>

<div align="center">

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/states-dark.svg"><img src="docs/assets/states-light.svg" alt="" width="70%"></picture>

### Hire the person you interviewed.

<sub>Sensors raise doubts. People make decisions.</sub>

<br>

Released under the [MIT License](LICENSE).

</div>
