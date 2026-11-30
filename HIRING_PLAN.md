> **Superseded on 30 Nov 2026 by [MASTER_PLAN.md](MASTER_PLAN.md).** Kept for reference; parts of this build are reused as described in MASTER_PLAN.md §12.

# Aphrodite Hiring Integrity: Implementation Plan

Extends the existing Aphrodite platform. Read alongside [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) and the design reference [design/aphrodite-preview.html](design/aphrodite-preview.html).

**One-line pitch:** follow one candidate from application to joining day, and show whether the same real person was there at every step.

---

## 1. Scope

### In scope (v1)
| # | Feature | Catches |
|---|---|---|
| F1 | Candidate case with hiring stages | Organises all evidence for one person |
| F2 | Face and voice matching between stages | **Proxy interviews** and joining-day swaps |
| F3 | Identity Thread view | Shows the whole journey at a glance |
| F4 | Stage examination (reuses current detectors) | Deepfake faces and synthetic voices |
| F5 | Cross-candidate alerts ("Doppelgänger") | One person interviewing under several names |
| F6 | ID document match | Interview face against the face on an uploaded ID |
| F7 | Reference call check | Synthetic referee voice, or a referee who is also a candidate |
| F8 | Integrity report and verification playbook | Gives the recruiter next steps instead of a verdict |
| F9 | Consent, retention and candidate response | Legal and fairness safeguards |
| F10 | Hiring Observatory | Analytics across all candidates |

### Out of scope (v1)
- Live detection while a call is in progress (meeting bots)
- Lip-sync checks (mouth movement against the audio)
- Detecting AI "interview copilots" that feed answers
- Emotion, personality or "honesty" analysis. **Never build this:** the science is weak, and the EU AI Act bans emotion recognition at work.
- Connecting to hiring systems (ATS). This plan prepares the API for it.

### Non-negotiable rules
1. **No automatic rejection.** Aphrodite flags, explains and suggests a verification step. A person decides.
2. **Consent before processing.** No face or voice embedding is created without a recorded consent entry.
3. **Wording:** "match", "no match", "needs review". Never "fraud", "liar" or "fake candidate".
4. **Delete by default.** Embeddings and recordings are deleted a set number of days after the hiring decision.

---

## 2. How it works

```mermaid
flowchart LR
    U[Recruiter uploads a stage] --> S[Stage scan]
    S --> D[Existing detectors\nface, voice, transcript, metadata]
    S --> E[Embedding step\nface + voice embeddings]
    E --> M[Match against\nearlier stages]
    E --> X[Search other\ncandidates]
    D --> F[Candidate fusion]
    M --> F
    X --> F
    F --> R[Integrity report\n+ playbook]
```

- A **stage** is one piece of evidence: a profile photo, an interview recording, a reference call, an ID image or a joining-day photo.
- Each stage is an ordinary Aphrodite scan (`scan_id`), so the existing pipeline, report and media endpoints are reused.
- The new **embedding step** turns faces and voices into embeddings: lists of numbers that are close together when the person is the same.
- **Candidate fusion** combines the stage results into a candidate-level status.

---

## 3. Backend

### 3.1 New dependencies
| Purpose | Library | Licence (confirm before shipping) |
|---|---|---|
| Face embeddings | `facenet-pytorch` (InceptionResnetV1, VGGFace2 weights) | MIT code; check the weights' terms |
| Voice embeddings | `speechbrain` with `speechbrain/spkrec-ecapa-voxceleb` | Apache-2.0 |
| Vector search | NumPy cosine similarity (v1); `sqlite-vec` if over ~50k embeddings | MIT/Apache |

Avoid InsightFace's pretrained models: they're licensed for non-commercial use only.

### 3.2 New modules
```
backend/app/
├── hiring/
│   ├── embeddings.py      # face + voice embeddings, quality checks
│   ├── matching.py        # stage-to-stage and cross-candidate comparison
│   ├── candidate_fusion.py# candidate status from all stages
│   ├── playbook.py        # verification steps for each finding
│   ├── consent.py         # consent records, retention, deletion
│   └── report.py          # candidate integrity report (template + LLM)
├── api/
│   ├── candidates.py      # candidate + stage endpoints
│   └── hiring_stats.py    # Hiring Observatory
└── db/migrations/002_hiring.sql
```

### 3.3 Embedding step (`embeddings.py`)
**Faces**
1. Use the frames the video pipeline already samples (up to 32).
2. Keep only good frames: one face, face at least 80 px wide, not too blurry (Laplacian variance), head roughly facing the camera (MediaPipe landmarks).
3. Embed each good frame. The stage's face embedding is the **mean of up to 12 best frames**, plus the individual vectors for the evidence view.
4. Record `face_quality`: good frames used, mean sharpness, and the reason if too few frames (`no_face`, `multiple_faces`, `too_blurry`).

**Voices**
1. Use the 16 kHz WAV already extracted. Remove silence with the existing RMS gate.
2. **Speaker separation (v1 simple version):** embed 3-second windows, cluster them, and treat the **largest cluster** as the candidate. A smaller cluster is the interviewer. Store both, and let the recruiter correct which is the candidate.
3. Need at least 10 seconds of candidate speech, or the voice match is marked `insufficient_audio`.

**Why this matters:** a poor-quality input must produce "needs review", never "no match". Most false alarms will come from bad webcams, not fraud.

### 3.4 Matching (`matching.py`)
- Compare each new stage with **every earlier stage** of the same candidate, using cosine similarity.
- Three bands, set separately for face and voice:

| Band | Meaning | Starting threshold (to be tuned) |
|---|---|---|
| `match` | Very likely the same person | face ≥ 0.75, voice ≥ 0.70 |
| `review` | Unclear: lighting, angle, mic or a real difference | in between |
| `mismatch` | Very likely a different person | face < 0.55, voice < 0.45 |

The thresholds are placeholders. **They must be tuned on real webcam and phone recordings in Phase H5** and stored in `config.yaml` under `hiring.thresholds`.

- **Cross-candidate search:** compare every new embedding with all candidates' embeddings in the same workspace. A face or voice above the `match` threshold under a **different** candidate creates a Doppelgänger alert.

### 3.5 Candidate status (`candidate_fusion.py`)
Deterministic rules, like the existing risk fuser:

| Status | When |
|---|---|
| `CONSISTENT` | Every face and voice comparison is `match`, and no detector flagged |
| `NEEDS_REVIEW` | Any `review` comparison, a low-quality stage, or one detector flag |
| `IDENTITY_BREAK` | Any `mismatch` between stages |
| `LINKED` | A Doppelgänger alert with another candidate |

`IDENTITY_BREAK` and `LINKED` can both apply. A detector flag (deepfake face or synthetic voice) adds `NEEDS_REVIEW` at least.

### 3.6 Database (`002_hiring.sql`)
```sql
CREATE TABLE candidates (
  id TEXT PRIMARY KEY, ref TEXT UNIQUE,          -- e.g. CND-0042
  display_name TEXT, role TEXT, created_at TEXT,
  status TEXT, decision TEXT, decided_at TEXT,   -- decision is set by a person
  delete_after TEXT
);
CREATE TABLE candidate_stages (
  id TEXT PRIMARY KEY, candidate_id TEXT, scan_id TEXT,
  kind TEXT,          -- photo | interview | reference | id_document | joining
  label TEXT,         -- "Round 2 · Technical"
  occurred_at TEXT, created_at TEXT, quality_json TEXT
);
CREATE TABLE embeddings (
  id TEXT PRIMARY KEY, stage_id TEXT, candidate_id TEXT,
  modality TEXT,      -- face | voice
  role TEXT,          -- candidate | interviewer | referee
  vector BLOB, quality REAL, created_at TEXT
);
CREATE TABLE comparisons (
  id TEXT PRIMARY KEY, candidate_id TEXT, stage_a TEXT, stage_b TEXT,
  modality TEXT, similarity REAL, band TEXT, evidence_json TEXT
);
CREATE TABLE doppelganger_alerts (
  id TEXT PRIMARY KEY, stage_id TEXT, other_candidate_id TEXT, other_stage_id TEXT,
  modality TEXT, similarity REAL, status TEXT, created_at TEXT  -- open | dismissed | confirmed
);
CREATE TABLE consents (
  id TEXT PRIMARY KEY, candidate_id TEXT, method TEXT,  -- recorded_notice | signed_form
  notice_version TEXT, recorded_by TEXT, recorded_at TEXT, withdrawn_at TEXT
);
CREATE TABLE candidate_responses (
  id TEXT PRIMARY KEY, candidate_id TEXT, finding_id TEXT, text TEXT, created_at TEXT
);
CREATE TABLE audit_log (
  id TEXT PRIMARY KEY, candidate_id TEXT, actor TEXT, action TEXT, at TEXT
);
```

Embeddings are stored as float32 bytes. They are biometric data: never exposed by the API, never sent to the LLM.

### 3.7 Endpoints
| Method | Path | Notes |
|---|---|---|
| POST | `/candidates` | `{display_name, role}`, returns `CND-xxxx` |
| GET | `/candidates` | Filters: status, role, search, cursor |
| GET | `/candidates/{id}` | The full `CandidateCase` (3.8) |
| POST | `/candidates/{id}/consent` | Must exist before any stage is processed |
| POST | `/candidates/{id}/stages` | multipart file + `kind`, `label`, `occurred_at`. Returns 202 with `stage_id`, `scan_id` |
| PATCH | `/candidates/{id}/stages/{stage}/speaker` | Recruiter corrects which voice cluster is the candidate |
| GET | `/candidates/{id}/compare?a=&b=` | Side-by-side evidence for one comparison |
| PATCH | `/alerts/{id}` | Dismiss or confirm a Doppelgänger alert, with a note |
| POST | `/candidates/{id}/responses` | Record the candidate's explanation for a finding |
| PATCH | `/candidates/{id}/decision` | A person records the hiring decision; starts the deletion timer |
| DELETE | `/candidates/{id}` | Deletes recordings, embeddings and stages; keeps a minimal audit entry |
| GET | `/hiring/stats` | Observatory data |

Stage processing reuses the SSE events from `/analyze/{scan_id}/events`, with two new stages: `embed` and `match`.

### 3.8 `CandidateCase` contract (abridged)
```jsonc
{
  "id": "…", "ref": "CND-0042", "display_name": "Sample Candidate", "role": "Backend Engineer",
  "status": ["IDENTITY_BREAK"],
  "consent": { "recorded": true, "method": "recorded_notice", "at": "…" },
  "stages": [
    { "id": "stg-1", "kind": "photo", "label": "Application photo", "scan_id": "…",
      "quality": { "face": "good", "voice": null },
      "detectors": [ { "id": "detector-genai", "flagged": false } ] },
    { "id": "stg-3", "kind": "interview", "label": "Round 2 · Technical", "scan_id": "…",
      "quality": { "face": "good", "voice": "good", "candidate_speech_s": 412 } }
  ],
  "links": [
    { "a": "stg-2", "b": "stg-3", "face": { "similarity": 0.81, "band": "match" },
      "voice": { "similarity": 0.34, "band": "mismatch" } }
  ],
  "doppelgangers": [
    { "id": "alert-7", "stage": "stg-3", "other_ref": "CND-0019", "modality": "voice",
      "similarity": 0.83, "status": "open" }
  ],
  "findings": [ { "id": "f-1", "text": "The voice in Round 2 does not match Round 1.",
                  "evidence": ["stg-2", "stg-3"], "severity": "high" } ],
  "playbook": [ { "title": "Run a short live re-verification call", "urgency": "before_offer" } ],
  "responses": [], "decision": null, "delete_after": null
}
```

### 3.9 Report and playbook
- **Template first** (always works), LLM wording optional. The LLM sees bands, quality and detector flags only, never embeddings or faces.
- Playbook rules (examples):

| Finding | Suggested step |
|---|---|
| Voice mismatch between rounds | Short live call with a different interviewer; ask about an answer from that round |
| Face mismatch on joining day | Hold system access; confirm against ID in person |
| Doppelgänger alert | Review both candidates side by side before contacting either |
| Low-quality stage | Ask for a clearer recording; don't treat as a finding |
| Synthetic voice on reference | Call the referee through the company's official number |

---

## 4. Frontend

### 4.1 Routes
| Route | Page |
|---|---|
| `/hiring` | **Candidate board** |
| `/hiring/new` | New candidate + consent |
| `/hiring/c/:id` | **Candidate case** (Identity Thread and everything else) |
| `/hiring/c/:id/compare/:a/:b` | **Mirror** comparison view |
| `/hiring/alerts` | Doppelgänger alerts |
| `/hiring/observatory` | Hiring Observatory |

The main nav gets a **Hiring** item. The existing Analyze, History and Observatory stay for single files.

### 4.2 Signature presentation for each feature
All screens use the approved Abyss and Marble themes, Bodoni Moda for headlines and verdict words, Instrument Sans for interface text and IBM Plex Mono for evidence. Colour rules stay the same: nacre for brand and the main action, the thermal ramp for model attention only, tier colours for risk only. **Each feature below has its own signature visual.**

#### F1 · Candidate board: "The Dossier Wall"
- Candidates as tall cards like case files, each with a **mini thread** along the bottom edge: one bead per stage, gaps shown as breaks.
- Card status uses a small serif word ("Consistent", "Needs review", "Break") and a tier-coloured edge. No faces on the board by default (privacy); a toggle reveals blurred thumbnails.
- Columns follow the hiring pipeline (Applied → Interviewing → Offer → Joined), and cards slide between columns as stages are added.

#### F2 + F3 · Identity Thread: "The Golden Thread"
The hero of the candidate case page.
- A horizontal timeline of stages drawn as **pearl beads** (reusing the nacre pearl from the brand mark), joined by **two parallel threads**: a fine line for face, a dotted line for voice.
- Each thread segment's style encodes the band:
  - `match`: solid, softly glowing
  - `review`: frayed (dashed, partly faded)
  - `mismatch`: **visibly cut**, with the two ends pulled slightly apart and a small cross-mark
- Hovering a segment shows the similarity and quality. Clicking opens the Mirror.
- On load, the threads draw from left to right once (respecting reduced motion), stopping at the first break.
- On phones, the thread becomes vertical.

#### F2 · Comparison: "The Mirror"
- Two stages side by side, each showing its **best frames as a contact strip** (6 frames).
- Between them, a vertical **similarity gauge** with the three bands marked, and a pointer at the score.
- Voice: two small waveforms of the candidate's speech with a matching gauge.
- Quality notes sit under each side ("Low light", "11 s of speech").
- A **"Swipe"** mode overlays the two best faces with a draggable divider, so the recruiter can judge for themselves.

#### F4 · Stage examination: "The Session Score"
- Reuses the filmstrip and waveform. Adds a **speaker ribbon** above the waveform: candidate and interviewer turns as two colours of ink, so the recruiter can see who spoke when and correct the assignment by clicking a turn.
- Deepfake and synthetic-voice flags appear as marks on this timeline, linked to the existing Two Examiners panel.

#### F5 · Doppelgänger alerts: "The Constellation"
- Each candidate is a star. A line joins two stars when a face or voice links them; line style shows face or voice, thickness shows similarity.
- Clusters of three or more candidates stand out as small constellations, a likely proxy ring.
- Each alert has a clear **Dismiss / Confirm** step with a required note. Dismissed links fade but stay in the audit log.
- Labelled plainly: "Possible same person. Review before acting."

#### F6 · ID document match: "The Passport Stamp"
- The ID image sits on a card with a **stamp** pressed over its corner showing the result ("Face matches Round 1", "Review", "No match"), in the matching band colour.
- The ID number is masked by default, with only the last four digits shown.

#### F7 · Reference call: "The Referee Card"
- A slim card for each referee: the stated name and company, the voice examiner result, and a check that the referee's voice is **not** one of the candidate's voices or another candidate's.
- A "Verified through official number" toggle that the recruiter ticks after calling the company.

#### F8 · Integrity report: "The Brief"
- Opens with a serif status line ("Consistent until Round 2.") instead of a score.
- Findings as short sentences with evidence chips that jump to the thread segment or Mirror.
- The playbook groups steps by **when**: "Before the next round", "Before the offer", "On joining day".
- A plain footer: "Aphrodite does not make hiring decisions."
- Exportable as a PDF for the hiring file (rendered by the backend, so viewers don't need a print button).

#### F9 · Consent and candidate response: "The Seal"
- Creating a candidate shows the **consent notice** with a wax-seal style button: "Record consent". No upload is possible until it is recorded.
- Each finding has a **"Candidate's explanation"** slot, shown beside the finding in the Brief.
- The decision step shows the **deletion countdown**: "Recordings and face/voice data will be deleted on 28 Jan 2027."

#### F10 · Hiring Observatory: "The Funnel Loom"
- The hiring funnel drawn as threads flowing through stages; threads that break at a stage are drawn in the critical colour, so the recruiter can see **where** breaks happen (Round 2? Joining day?).
- Stat tiles: candidates checked, breaks found, review rate, median time to resolve, alerts dismissed vs confirmed.
- A **quality panel**: how often stages were "needs review" because of poor recordings. This tells the team to fix interview setups, not candidates.

### 4.3 New components
`IdentityThread`, `ThreadSegment`, `PearlBead`, `Mirror`, `SimilarityGauge`, `SwipeCompare`, `SpeakerRibbon`, `DossierCard`, `Constellation`, `PassportStamp`, `RefereeCard`, `Brief`, `ConsentSeal`, `FunnelLoom`.

### 4.4 Sample mode
MSW fixtures for three made-up candidates, clearly labelled as samples:
1. **Consistent**: four stages, all matches.
2. **Proxy**: face matches throughout, but the voice breaks at Round 2.
3. **Ring**: the Round 2 voice of candidate 2 also appears under candidate 3.

Sample faces use generated contour portraits (like the brand image), never real people.

---

## 5. Build phases

| Phase | Backend | Frontend | Done when |
|---|---|---|---|
| **H1 · Same person?** | `embeddings.py`, `matching.py`, a `POST /hiring/compare` endpoint for two files | Mirror page with gauge and contact strips | Two uploads produce match / review / mismatch with evidence |
| **H2 · Candidate case** | Migration, candidates and stages API, consent, stage processing with `embed` and `match` events | Dossier Wall, new-candidate + Consent Seal, Golden Thread | A candidate with four stages shows a thread with a correct break |
| **H3 · Examination detail** | Speaker clustering + correction endpoint; detector results attached to stages | Session Score with speaker ribbon; Passport Stamp; Referee Card | Interviewer and candidate voices separated and correctable |
| **H4 · Doppelgänger** | Cross-candidate search, alerts API | Constellation, alert review flow | A shared voice across two candidates raises an alert |
| **H5 · Calibration** | Evaluation script over a labelled clip set; tune thresholds; record error rates by group | Quality notes everywhere | Thresholds set from data; false-alarm rate written in the README |
| **H6 · Brief, retention, observatory** | Candidate fusion, report + playbook, PDF export, decision + deletion job, audit log, stats | Brief, response slots, Funnel Loom | Full sample journey demo; deletion verified |

**H1 is useful on its own** and is the right first milestone.

---

## 6. Testing

| Area | Tests |
|---|---|
| Embeddings | Same clip twice gives similarity ≈ 1; quality filter rejects blurry, tiny or multi-face frames |
| Matching | Band boundaries; low quality always yields `review`, never `mismatch` |
| Speaker clustering | Two-voice synthetic clip splits into two clusters; correction endpoint swaps roles |
| Candidate fusion | Table-driven tests for every status rule |
| Consent | Stage upload without consent returns `consent_required`; withdrawal blocks new processing |
| Retention | Deletion removes files, embeddings and comparisons; audit entry remains |
| Privacy | API responses never contain vectors; LLM prompt never contains vectors or images |
| Frontend | Thread renders each band; Mirror gauge positions; Constellation dismiss flow; both themes at 400 px and 1440 px |

### Calibration set (Phase H5)
- Recordings of **consenting volunteers**: each person twice on different days, devices and lighting, plus pairs of different people.
- Cover different skin tones, accents, phone and laptop webcams, and poor connections.
- Report the false-mismatch rate overall **and per group**. If one group's rate is clearly higher, fix that before using the feature.
- Record where each clip came from and its consent in `tests/fixtures/SOURCES.md`.

---

## 7. Risks

| Risk | Mitigation |
|---|---|
| Webcam quality causes false mismatches | Quality gating; `review` band; Mirror lets people judge; calibration on real clips |
| Unequal error rates across groups | Per-group measurement in H5; no automatic decisions |
| Wrong speaker taken as the candidate | Speaker ribbon with one-click correction |
| Biometric data misuse | Consent first, never exposed, deletion timer, audit log |
| Twins or close relatives | `match` is "very likely same person", not proof; the playbook always ends with a human check |
| Over-trust by recruiters | Wording rules, "does not make hiring decisions" footer, candidate response slot |

---

## 8. Open questions
1. **Who is the first user:** a college placement cell, a staffing agency, or an IT company's HR team? This changes the stage list.
2. **Retention period:** 30, 60 or 90 days after the decision?
3. **Languages for transcripts and reports:** English only for v1?
4. **Calibration volunteers:** can you gather 20–30 people (friends, classmates) willing to record short consented clips?
