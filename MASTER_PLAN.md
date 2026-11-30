# Aphrodite: Master Implementation Plan

**Proof-based remote hiring, from invitation to joining day.**

This plan replaces [HIRING_PLAN.md](HIRING_PLAN.md). The detection engine described in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) stays, but becomes one part of a larger system. The visual reference is still [design/aphrodite-preview.html](design/aphrodite-preview.html).

---

## Contents
0. [Decisions](#0-decisions)
1. [Product definition](#1-product-definition)
2. [Users and permissions](#2-users-and-permissions)
3. [Core concepts](#3-core-concepts)
4. [End-to-end flow](#4-end-to-end-flow)
5. [Information architecture](#5-information-architecture)
6. [Design language for the hiring system](#6-design-language-for-the-hiring-system)
7. [Page-by-page specification](#7-page-by-page-specification)
8. [Feature specifications](#8-feature-specifications)
9. [Data model](#9-data-model)
10. [API](#10-api)
11. [Architecture and infrastructure](#11-architecture-and-infrastructure)
12. [What happens to the current code](#12-what-happens-to-the-current-code)
13. [Build phases](#13-build-phases)
14. [Testing, calibration and fairness](#14-testing-calibration-and-fairness)
15. [Legal and ethical requirements](#15-legal-and-ethical-requirements)
16. [Risks](#16-risks)

---

## 0. Decisions

### 0.1 Confirmed (30 Nov 2026)
Set by the product owner, or delegated to the planner and decided as below.

| Topic | Decision |
|---|---|
| App name | **Aphrodite** (no sub-brand) |
| Product | A **proof-based remote hiring system**, not a fraud detector with a hiring tab |
| First customer | **Small and mid-sized tech companies hiring remotely** (10–500 employees), technical and product roles. Check this with real recruiters once the app is demoable. |
| Candidate side | **Yes.** Candidates get their own portal (Passage). |
| Data retention | **30 days after a case closes**, fixed. While an accepted offer waits for joining, only the data needed for the Day One check is kept (§8.16). |
| ID documents | **Aadhaar card or PAN card.** Candidates upload the card as it is. Aphrodite masks the Aadhaar number automatically before saving (§8.4). |
| Language | **English only** |
| Calibration | **20 volunteers** (§14.2) |
| Deployment | **Decided after the whole app is built.** Develop and demo locally with Docker. |

---

## 1. Product definition

### 1.1 One sentence
> **Aphrodite takes a remote hire from invitation to joining day, and settles every doubt with fresh evidence instead of a detector score.**

### 1.2 The question we answer
Fraud tools ask: *"Does this candidate look fake?"*
Aphrodite asks: **"What has been proven about this person, and what is still open?"**

### 1.3 Principles
These are rules that decide disputes during the build.

1. **A sensor can raise a doubt. It can never reject anyone.** Deepfake scores, voice matches and metadata checks create *doubts*. Only a person makes decisions.
2. **Every doubt has a way out.** If something is in doubt, the candidate gets a fair way to resolve it: a fresh challenge, an explanation, or a live check with a person.
3. **Proof runs both ways.** Candidates can verify the employer, the invitation and the offer. Employers verify the candidate.
4. **Identity and ability are proven together.** The right person may not have the claimed skills, and a skilled answer may come from the wrong person.
5. **Show the candidate what we measure.** The candidate sees what is recorded, why, for how long, and what's still open.
6. **Honest words.** "Proven" means "passed the agreed checks", not "certain". "In doubt" never becomes "fraud" in the interface.
7. **Delete by default.** All of a candidate's personal data is deleted **30 days after their case closes**. While they wait to join, anything not needed for the Day One check is deleted early (§8.16). The Aadhaar number is masked before anything is saved.

### 1.4 What we build and don't build
| Build | Don't build |
|---|---|
| Roles with required proofs | Job board, job search or sourcing |
| Signed invitations and offers, public verification | Payroll, HR records, onboarding paperwork |
| Candidate portal and Proof Room (recorded checks) | Our own live video-call platform (v1 uploads recordings from Zoom, Meet or Teams) |
| Claim Map from the résumé, interview kits | AI ranking, AI scoring of candidates, automatic rejection |
| Identity anchor, identity matching, presence checks | Emotion, personality or "honesty" analysis |
| Doubts, challenges and human review | Claims that we detect hidden AI helpers reliably |
| Sealed independent ratings, decision record | Background checks (criminal, credit). Link out to providers instead. |
| Day One handover check | |
| Insights, including fairness and sensor reliability | |

---

## 2. Users and permissions

| Role | Who | Can |
|---|---|---|
| **Owner** | Company admin | Everything, including workspace verification and deleting data |
| **Recruiter** | Talent team | Create roles and invitations, manage candidates, review doubts, send challenges |
| **Interviewer** | Engineers and managers | See interview kits for assigned candidates, upload recordings, submit ratings |
| **Hiring manager** | Decision maker for a role | Everything an interviewer can, plus the Decision Room and offers |
| **Candidate** | Applicant (no password account) | Their own application, Proof Room, challenges, explanations, data rights |
| **Public** | Anyone | Seal Check (verify an invitation or offer) and the employer's Hiring Charter |

Interviewers only see evidence for candidates they're assigned to. **Raw face and voice data is never visible to anyone.** People see frames, recordings and match results.

---

## 3. Core concepts

### 3.1 Glossary
| Concept | Meaning |
|---|---|
| **Workspace** | One employer. Has a verified domain and a signing key. |
| **Role** | A job opening, with its **Proof Recipe** |
| **Proof Recipe** | Which proofs this role requires, at which step, and how |
| **Case** | One candidate's application to one role |
| **Proof** | One of four things to establish: **Presence, Identity, Ability, Handover** |
| **Evidence** | A recording, image, document, rating or check result attached to a proof |
| **Sensor** | An automated check: deepfake detectors, face and voice matching, metadata, transcript |
| **Doubt** | Something a sensor or a person flagged as needing resolution |
| **Challenge** | A fresh, specific task that can resolve a doubt |
| **Decision** | A recorded human decision with reasons and the ledger snapshot it was based on |

### 3.2 The four proofs
| Proof | Question | Typical evidence |
|---|---|---|
| **Presence** | Is a live person taking part, in real time? | Spoken random phrase, head-turn prompt, detector checks during the Proof Room |
| **Identity** | Is it the same person all the way through, and do they match their ID? | Aadhaar or PAN card + selfie (anchor), face and voice matching across every stage |
| **Ability** | Can they back up the key claims for this role? | Claim Map, screening answers, interview ratings, work sample |
| **Handover** | Is the person joining the person who was hired? | Day One check against the identity anchor |

### 3.3 Proof states
```
OPEN ──► PROVEN
  │
  └────► IN_DOUBT ──► RESOLVED (proven after challenge)
                 └──► UNRESOLVED (person reviewed, could not be settled)
                 └──► WAIVED (person accepted without proof, reason required)
```
- **RESOLVED is shown with a gold seam (kintsugi, §6.2).** A candidate who cleared a doubt must not look worse than one who never had one.
- **UNRESOLVED is grey, not red.** It means "not established", not "guilty".

### 3.4 Doubt lifecycle
```
RAISED ──► CHALLENGE_SENT ──► RESPONDED ──► UNDER_REVIEW ──► RESOLVED
   │                                                     └─► UNRESOLVED
   └──► DISMISSED (reviewer judged the sensor wrong, reason required)
```
Every transition is written to the audit log with who did it and why.

---

## 4. End-to-end flow

### 4.1 The whole journey
```mermaid
flowchart TD
    A[Recruiter creates Role\nand Proof Recipe] --> B[Signed invitation sent]
    B --> C[Candidate opens invite\nSeal Check shows the employer is verified]
    C --> D[Candidate reads what will be recorded\nand records consent]
    D --> E[Proof Room\ndevice check, identity anchor, presence, screening]
    E --> F[Sensors run\nPresence and Identity proofs update]
    F --> G[Claim Map from résumé\nrecruiter approves claims and questions]
    G --> H[Human interviews\nkits, recordings uploaded, sealed ratings]
    H --> I{Any doubts?}
    I -- yes --> J[Doubt Desk\nchallenge or explanation, human review]
    J --> I
    I -- no --> K[Decision Room\nsealed ratings revealed, person decides]
    K --> L[Signed offer\ncandidate can verify it]
    L --> M[Day One handover check]
    M --> N[Case closed\ndeleted after 30 days]
```

### 4.2 Journeys by user

**Recruiter (Priya, sample persona)**
1. Opens **Today**: two doubts to review, three interviews today.
2. Creates "Backend Engineer" from a template and adjusts the Proof Recipe. The **burden meter** shows the candidate will spend about 14 minutes on proofs.
3. Sends invitations. Each invite is signed by the workspace.
4. Reviews a voice mismatch in **Doubt Desk** and sends a "short live call" challenge.
5. Watches the **River** for stuck candidates.

**Candidate (Arjun, sample persona)**
1. Receives an invite. Opens it and sees the **Seal**: "Signed by Northwind Labs · verified domain northwind.dev".
2. Reads **What we'll ask of you**: four steps, about 14 minutes, what is recorded, deletion date. Records consent.
3. Completes the **Proof Room** at home.
4. Sees his **Passage** page: Presence proven, Identity proven, Ability in progress.
5. Later gets a calm notice: "One more check needed for Round 2", chooses a live call, and the doubt resolves with a gold seam.
6. Receives an offer and verifies it in **Seal Check**.

**Interviewer (Dev, sample persona)**
1. Opens the **Prompter** for Arjun: approved claims, questions and follow-up ladders.
2. Interviews on Zoom, uploads the recording.
3. Submits a **sealed rating** without seeing other ratings.

**Hiring manager (Meera, sample persona)**
1. Opens the **Decision Room**. All sealed ratings are revealed at once next to the requirements and the ledger.
2. Records the decision with reasons. Sends the signed offer.

---

## 5. Information architecture

### 5.1 Three surfaces
| Surface | URL root | Who |
|---|---|---|
| **Studio** | `/studio/*` | Employer team (signed in) |
| **Passage** | `/p/:token/*` | Candidate (secure link, no password) |
| **Public** | `/`, `/seal`, `/charter/:workspace` | Anyone |

The current Analyze, History and Observatory pages move to **`/lab`**: a public demo of the detection engine, linked from the landing page and labelled "Detection Lab". They stop being the product's main navigation.

### 5.2 Route map
| Route | Page | Section |
|---|---|---|
| `/` | Landing | 7.1 |
| `/seal` | Seal Check | 7.2 |
| `/charter/:workspace` | Hiring Charter | 7.3 |
| `/lab` | Detection Lab (current Analyze, Report, History) | 7.4 |
| `/studio/signin` | Sign in | 7.5 |
| `/studio` | Today | 7.6 |
| `/studio/roles` | Role Atlas | 7.7 |
| `/studio/roles/new`, `/studio/roles/:id/recipe` | Recipe Composer | 7.8 |
| `/studio/roles/:id` | The River (role pipeline) | 7.9 |
| `/studio/cases/:id` | The Ledger (candidate file) | 7.10 |
| `/studio/cases/:id/claims` | Claim Map | 7.11 |
| `/studio/cases/:id/exhibits/:eid` | Exhibit viewer | 7.12 |
| `/studio/doubts` | Doubt Desk | 7.13 |
| `/studio/interviews/:id` | Prompter (interview kit) | 7.14 |
| `/studio/cases/:id/decide` | Decision Room | 7.15 |
| `/studio/cases/:id/offer` | Offer Composer | 7.16 |
| `/studio/cases/:id/day-one` | Handover Gate | 7.17 |
| `/studio/insights` | Insights | 7.18 |
| `/studio/settings/*` | Workspace, team, charter, data policy | 7.19 |
| `/p/:token` | Invite Landing | 7.20 |
| `/p/:token/journey` | Passage (candidate home) | 7.21 |
| `/p/:token/room` | Proof Room | 7.22 |
| `/p/:token/doubt/:id` | Challenge Room | 7.23 |
| `/p/:token/offer` | Offer view | 7.24 |
| `/p/:token/data` | Your Data | 7.25 |

### 5.3 Studio navigation
A left rail on desktop (icons + labels), a bottom bar on phones:

**Today · Roles · Doubts · Insights · Settings**, plus a global search (`/` key) for candidates and roles. The Doubts item carries a count.

---

## 6. Design language for the hiring system

The approved Abyss (dark) and Marble (light) themes, fonts and colour rules stay exactly as in [design/aphrodite-preview.html](design/aphrodite-preview.html). This section adds the **hiring vocabulary**: a small set of visual symbols used consistently everywhere, so every page feels like one product while each still has its own signature.

### 6.1 Typography roles (unchanged faces)
| Face | Used for |
|---|---|
| Bodoni Moda | Page titles, verdict words ("Proven"), candidate names, big numbers |
| Instrument Sans | Interface, body text, buttons |
| IBM Plex Mono | Evidence IDs (E-04), timestamps, similarity values, case refs (CASE-0042) |

### 6.2 The proof glyph
One symbol for proof state, used on every page:

| State | Glyph | Colour |
|---|---|---|
| Open | Hollow ring | `--ink-3` |
| Proven | Filled pearl (nacre gradient) | nacre |
| In doubt | Pearl with a hairline crack | `--med` |
| Resolved | Pearl with a **gold seam** along the crack (kintsugi) | nacre + gold `#D8B25A` / light `#9A7420` |
| Unresolved | Matte grey pearl | `--ink-3` |
| Waived | Hollow ring with a small diagonal mark | `--ink-3` |

**The four-pearl row** (Presence · Identity · Ability · Handover) is the candidate's signature mark, shown next to their name everywhere.

### 6.3 New tokens
```css
--seam: #D8B25A;            /* kintsugi gold, dark theme */
--seam-light: #9A7420;      /* kintsugi gold, light theme */
--proof-open: var(--ink-3);
--proof-doubt: var(--med);
--sealed: color-mix(in srgb, var(--accent) 20%, var(--panel));
```
Gold is reserved for resolved doubts and seals. It never appears as decoration.

### 6.4 Motion rules
- One orchestrated moment per page (named in each page spec as **Moment**).
- Respect `prefers-reduced-motion` everywhere: moments become instant state changes.
- No celebratory confetti. A hire is serious.

### 6.5 Language rules
| Never | Instead |
|---|---|
| Fraud, fake candidate, liar, cheating | In doubt, not established, needs a fresh check |
| Rejected by AI | (Never happens) |
| Verified human | Presence proven |
| 100% match | Strong match |

### 6.6 Every page must have
1. A **signature visual** (named in the spec)
2. Designed **empty, loading and error** states
3. Checked in **both themes**, at **400px and 1440px**, keyboard only
4. **Sample mode**: the whole product runs on clearly labelled sample data (MSW), for demos and portfolio use

---

## 7. Page-by-page specification

Each page lists: **Purpose · Layout · Signature · Moment · Key interactions · States · Data**.

---

### PUBLIC

#### 7.1 Landing `/`
- **Purpose:** explain the product in one screen, offer the live sample, link the Detection Lab.
- **Layout:** headline left, signature visual right; below, the four proofs as a horizontal strip; below that, "Proof runs both ways" two-column section; footer with Lab link.
- **Signature: "The Two Halves".** The brand pearl splits into two half-shells: the left labelled *Employer*, the right *Candidate*. Each half carries its own proofs (employer: verified domain, signed invite, signed offer; candidate: presence, identity, ability, handover). They close into one pearl to form the seal.
- **Moment:** on load, the halves drift together and close once.
- **Interactions:** "Try the sample workspace" (enters Studio in sample mode), "Verify an invitation" (Seal Check), "Detection Lab".
- **Copy:** headline "Hire the person you interviewed."; sub "Aphrodite proves presence, identity and ability at every step of remote hiring, and gives every doubt a fair way out."

#### 7.2 Seal Check `/seal`
- **Purpose:** anyone can check an invitation or offer is genuine. This targets fake recruiters and fake offer letters.
- **Layout:** one centred field: paste a seal code, or open from a QR link (`/seal?c=...`).
- **Signature: "The Pressed Seal".** A wax-like seal in the nacre palette, embossed with the workspace monogram.
  - **Valid:** the seal presses down and shows: employer name, verified domain, document type, issued date, candidate initials, status (active / withdrawn).
  - **Invalid or altered:** the seal cracks, with the reason in plain words ("This code was not issued by any Aphrodite workspace").
  - **Withdrawn:** the seal shows a matte grey ring and "Withdrawn on 2 Dec".
- **Always shown:** a fixed safety panel: "Real employers on Aphrodite never ask for money for interviews, training, equipment or offers." Plus the official cybercrime reporting site.
- **Lookalike warning:** if the verified domain looks like a well-known brand but isn't (e.g. `infosys-careers.co`), show "This is not infosys.com" (§8.1).

#### 7.3 Hiring Charter `/charter/:workspace`
- **Purpose:** a public, plain-language page explaining what this employer records, why, and for how long. Linked from every invite.
- **Signature: "The Charter Scroll".** A single tall column like a printed charter: each section has a small proof glyph in the margin, retention shown as a **retention ruler** (slim-down while waiting to join, then 30 days from case close to deletion), and the employer's seal at the bottom.
- **Content:** proofs required (by role type), what is recorded, who can see it, retention, how to challenge a doubt, how to request deletion, contact.

#### 7.4 Detection Lab `/lab`
- The current Analyze → Report → History flow, unchanged in function, restyled with a header "Detection Lab · the sensors behind Aphrodite".
- **Signature:** keeps the current contour portrait lens and heatmap. Adds a ribbon: "These sensors raise doubts in Aphrodite hiring. They never decide."

---

### STUDIO (employer)

#### 7.5 Sign in `/studio/signin`
- Email magic link. Sample mode: "Enter sample workspace".
- **Signature:** the pearl in the centre with a thin ring of the four proof glyphs orbiting slowly.

#### 7.6 Today `/studio`
- **Purpose:** the recruiter's daily starting point. What needs a human now?
- **Layout:** top: **the Day Dial**. Left (main): **the Docket**. Right: **Recent resolutions**.
- **Signature 1: "The Day Dial".** A horizontal arc from 08:00 to 20:00. Today's interviews are beads on the arc, Proof Room sessions are smaller beads, deadlines for challenges are tick marks. A thin "now" needle moves along it.
- **Signature 2: "The Docket".** A single column of cards, each one item needing a human: a doubt to review, a challenge response arrived, ratings complete and ready for decision, a Day One check due. Each card: candidate name (serif), four-pearl row, one-line reason, deadline in mono, one primary action.
- **Moment:** on first open of the day, docket cards stack in from top, one after another.
- **Empty state:** the dial with no beads and the line "Nothing needs you right now." in serif.
- **Data:** `GET /studio/today`.

#### 7.7 Role Atlas `/studio/roles`
- **Purpose:** all open roles at a glance.
- **Layout:** grid of role cards; filter chips (Open, Paused, Closed); "New role".
- **Signature: "The Recipe Glyph".** Each card shows a four-quadrant glyph: each quadrant is one proof, filled to the strength the recipe requires (none / light / standard / strict). Two roles with different rigour look visibly different. Under it, a **mini river**: candidate counts per stage as small dots.
- **Card content:** role title (serif), team, location policy, days open, candidates in progress, open doubts.

#### 7.8 Recipe Composer `/studio/roles/new`, `/studio/roles/:id/recipe`
- **Purpose:** define the role and exactly what must be proven at which step.
- **Layout:** three columns.
  1. **Steps rail** (left): the hiring steps for this role (Invite → Proof Room → Screen → Interview 1 → Interview 2 → Decision → Offer → Day One). Steps can be added, removed and reordered.
  2. **Proof blocks** (centre): a palette of blocks (Identity anchor, Presence phrase, Head-turn, Recorded screening question, Work sample, Live interview, Reference, Day One check). Drag a block onto a step.
  3. **Candidate preview** (right): a phone-sized preview of what the candidate will see, updating live.
- **Signature: "The Burden Meter".** A horizontal bar at the bottom shows the **total time the candidate will spend on proofs**, broken into segments per block. Above 25 minutes, the bar turns amber with "Candidates may drop out. Consider removing a block." This keeps the employer honest about the cost to applicants.
- **Moment:** dropping a block makes it settle into its step with a small press, and the burden meter extends.
- **Requirements section:** 3–6 must-have requirements for the role, which later feed the Claim Map and Decision Room.
- **Templates:** Backend Engineer, Frontend Engineer, Data Analyst, Product Designer, Support Engineer.

#### 7.9 The River `/studio/roles/:id`
- **Purpose:** see every candidate's progress through this role.
- **Layout:** full-width visual, with a table toggle.
- **Signature: "The River".** Stages are vertical banks from left to right. Each candidate is a pearl floating in the river at their current stage, showing a tiny four-dot proof row. Pearls with an open doubt carry a hairline crack. Pearls that have waited longer than the role's target time drift slightly downward and turn translucent, so **stuck candidates are visible by position**.
- **Interactions:** hover a pearl for name and status; click to open the Ledger; drag a pearl to another bank to move the stage (with confirmation); filter to "In doubt" or "Stuck".
- **Table view:** name, stage, four-proof row, days in stage, open doubts, next action. Sortable, keyboard friendly.
- **Moment:** on load, pearls flow in from the left and settle at their stage.

#### 7.10 The Ledger `/studio/cases/:id`
The heart of the product: one candidate's case.
- **Layout:**
  - **Header:** candidate name (serif), role, case ref (mono), four-pearl row, current stage, next action button.
  - **Main: the four pillars.**
  - **Below: the Case Timeline.**
  - **Side panel:** contacts, consent record, deletion date, audit log link.
- **Signature: "The Four Pillars".** Four tall columns, one per proof, drawn like an architectural elevation. Each pillar fills from the bottom with **evidence stones**: each stone is a piece of evidence (mono label "E-04 · Round 2 recording"), coloured by what it showed (supports / neutral / raised doubt). The capital (top) of each pillar shows the proof glyph and state in serif ("Proven", "In doubt").
  - A doubt appears as a crack running across the stone that raised it. When resolved, the crack fills with a **gold seam**, and the challenge evidence sits as a new stone above it.
- **Case Timeline:** a horizontal timeline of every event (invite sent, consent, Proof Room, interviews, doubts, challenges, decision), with evidence IDs. It reuses the **Golden Thread** from the current build as the **identity line** running through the timeline: solid while identity matches, frayed when in review, cut at a mismatch, gold-seamed when resolved.
- **Moment:** pillars rise to their current height on load, stones settling one by one.
- **Interactions:** click a stone to open its Exhibit; click a crack to open the doubt; "Send challenge", "Add evidence", "Open Claim Map", "Go to Decision Room".
- **States:** "Waiting for candidate to start Proof Room" shows empty pillars with dotted outlines and the invite status.

#### 7.11 Claim Map `/studio/cases/:id/claims`
- **Purpose:** turn the résumé into specific claims to test, and track which ones have evidence.
- **Layout:** the résumé on the left as a clean document; **marginalia** on the right.
- **Signature: "Marginalia".** Claims in the résumé are underlined with a fine nacre line. Each underline connects with a hairline to a margin note on the right containing:
  - the claim in short form ("Led migration to Postgres, 2024")
  - its link to a role requirement
  - status glyph: **untested** (hollow) / **supported** (pearl) / **thin** (half-filled: answers lacked depth) / **contradicted** (crack)
  - the questions planned for it, and links to answer timestamps once interviews happen
- **Interactions:** recruiter approves, edits or removes AI-suggested claims (nothing is used until approved); drag a claim onto an interview to assign it; filter by requirement.
- **Moment:** after extraction, underlines draw in across the résumé one by one, then the hairlines reach out to the margin.
- **Honesty note:** shown at the top: "Claims are suggested by AI from the résumé. Approve only the ones worth testing. Aphrodite never scores the candidate."

#### 7.12 Exhibit viewer `/studio/cases/:id/exhibits/:eid`
- **Purpose:** inspect one piece of evidence in depth.
- **Signature: "Exhibit Card".** Evidence is framed like a museum exhibit: mono exhibit number (E-07), title in serif, capture details (date, device, duration), and the evidence body.
- **Bodies by type (mostly reuse):**
  - Recording: filmstrip + waveform + **Speaker Ribbon** + transcript with claim links
  - Image or ID: heatmap viewer (reused) or **Passport Stamp** (reused)
  - Comparison: **Mirror** with similarity gauge and swipe compare (reused)
  - Sensor results: **Two Examiners** panel (reused)
- **Footer:** "Used in: Identity proof · Doubt D-03", retention date, who viewed it (from audit log).

#### 7.13 Doubt Desk `/studio/doubts`
- **Purpose:** review and resolve doubts across all cases.
- **Layout:** a list of doubts on the left; the selected doubt on the right.
- **Signature: "The Resolution Path".** The selected doubt is shown as a short path of stations: **Raised → Challenge → Response → Review → Outcome**. Each station holds its evidence. The current station glows softly. The final station is where the reviewer chooses:
  - **Resolve** (proof becomes Resolved, gold seam)
  - **Dismiss** (sensor judged wrong; reason required; feeds sensor reliability, §7.18)
  - **Mark unresolved** (grey; reason required)
- **Raised station shows:** which sensor raised it, the evidence (Mirror or exhibit), the sensor's **known reliability** ("Voice match doubts were dismissed 31% of the time in the last 90 days") so reviewers don't over-trust sensors.
- **Challenge station:** choose a challenge type (§8.8) with a deadline; preview what the candidate will see.
- **Moment:** on resolve, the crack in the stone fills with gold along its length.
- **List filters:** by stage, by sensor, by age, by role.

#### 7.14 Prompter `/studio/interviews/:id`
- **Purpose:** everything an interviewer needs before, during and after an interview.
- **Layout:** three tabs: **Before · During · After**.
- **Signature: "The Depth Ladder".** Each assigned claim is a card with a question and **three rungs** of follow-ups (surface → mechanism → trade-off). During the interview, the interviewer taps the rung they reached. This turns "seemed good" into a record of how deep the candidate could go.
- **Before:** candidate summary, four-pearl row, approved claims, rubric for this interview.
- **During:** minimal, distraction-free view: current claim card, depth ladder, a notes field, a timer. Large tap targets.
- **After:** upload the recording (Zoom/Meet/Teams file), complete the **sealed rating** (rubric per requirement, anchored descriptions for each score, overall recommendation), submit. Ratings are sealed: hidden from everyone, including other interviewers, until the Decision Room reveal.
- **Moment:** submitting the rating shows the card folding and a small seal pressing closed.

#### 7.15 Decision Room `/studio/cases/:id/decide`
- **Purpose:** make the hiring decision with all evidence, without anchoring on the loudest opinion.
- **Layout:** requirements as rows; columns for evidence and each interviewer's rating; ledger summary on top.
- **Signature: "The Sealed Reveal".** Each interviewer's rating sits as a closed seal. The hiring manager clicks **Reveal all**, and every seal opens at the same moment, showing the ratings side by side. Disagreements (a spread of two or more points) are highlighted for discussion. Ratings are revealed together because seeing one rating first biases how people read the others.
- **Requirements grid:** each row is a requirement; cells show supporting claims (Claim Map), depth ladder results and ratings. Missing evidence shows as an empty cell outline.
- **Ledger strip:** the four-pearl row with any open doubts. **If any proof is In doubt, the Hire button is disabled** with "Resolve or mark doubts before deciding."
- **Decision:** Hire / Don't hire / Hold, with a required written reason. The ledger snapshot is stored with the decision.

#### 7.16 Offer Composer `/studio/cases/:id/offer`
- **Purpose:** produce a signed offer the candidate can verify.
- **Signature: "The Signed Letter".** A letter-style page with the workspace seal at the foot, a QR code and a mono seal code. A side panel shows exactly what is signed (employer, role, candidate initials, date, a hash of the letter). Editing the letter after signing breaks the seal visibly in preview.
- **Actions:** Sign and send, Withdraw (the seal in Seal Check then shows "Withdrawn").

#### 7.17 Handover Gate `/studio/cases/:id/day-one`
- **Purpose:** confirm the person joining is the person who was hired.
- **Signature: "The Gate".** Two door panels. The left shows the anchor still and best interview frame from the Day One Capsule; the right shows today's capture (taken by the candidate in Passage or by IT in person). On a strong match, the doors open and the Handover pearl fills. On review or mismatch, the doors stay shut with "Confirm in person against the ID document" and the path to a doubt.
- **Moment:** the doors opening.
- **After:** the case closes, and the 30-day deletion countdown starts.

#### 7.18 Insights `/studio/insights`
- **Purpose:** how hiring is going, and **how trustworthy the sensors are**.
- **Sections and signatures:**
  1. **"The Delta"**: stage-by-stage flow of candidates across all roles, as a river delta that narrows at each stage, with drop-off widths. Hover a channel for counts.
  2. **"Doubt Lifecycle"**: a flow from *sensor* → *doubt raised* → *outcome* (resolved, dismissed, unresolved). This shows how many doubts were real.
  3. **"Sensor Report Card"**: each sensor gets a card with how many doubts it raised and how often reviewers dismissed them (a high dismissal rate suggests false alarms). Shown as a stamped card with a grade line. **Sensors are graded by outcomes**, not by vendor claims.
  4. **"Fairness Lens"**: doubt-raised and dismissal rates split by device type, connection quality and (only if candidates volunteered it) self-described group. A clear gap gets a warning panel. Groups with fewer than 20 cases are not shown, to protect privacy and avoid noisy conclusions.
  5. **"Candidate Burden"**: median minutes candidates spent on proofs per role, and drop-off after Proof Room.
- Stat tiles at top: cases open, median days to decision, doubts open, doubts resolved this month.

#### 7.19 Settings `/studio/settings/*`
- **Workspace:** name, logo, **domain verification** (§8.1) shown as a three-step path with status seals.
- **Team:** members and roles.
- **Charter:** edit the public Hiring Charter with live preview.
- **Data policy (read-only):** the fixed **retention ruler**, showing what is slimmed, what is deleted and what anonymous records remain (§8.16). Employers can't extend it. A list shows cases due for slim-down or deletion this week.
- **Signing key:** status, rotation (old seals stay checkable).

---

### PASSAGE (candidate)

The candidate side uses the same design system but a **calmer** layout: one column, larger type, one primary action per screen, no dashboard density. Passage works fully on a phone.

#### 7.20 Invite Landing `/p/:token`
- **Purpose:** prove the employer is real, show what will be asked, record consent.
- **Signature: "Seal First".** The first thing on screen is the employer's **pressed seal** (same as Seal Check), with "Signed by Northwind Labs · northwind.dev · verified". Below it, the safety line about never paying.
- **"What we'll ask of you":** a vertical list of the steps in this role's recipe, each with a time estimate, what is recorded, and who sees it. Total time at the bottom (from the burden meter).
- **Consent:** the **Consent Seal** (reused): a button that presses a seal. Separate, optional checkboxes for voluntary fairness information. Link to the full Charter.
- **Alternative route:** "Can't use a camera or microphone, or need adjustments?" opens a request form; a recruiter is notified (§8.15).

#### 7.21 Passage `/p/:token/journey`
- **Purpose:** the candidate's home: where they are, what's proven, what's next.
- **Signature: "The Path of Pearls".** A vertical path down the page. Each step of the recipe is a station. Completed stations hold pearls; the current station is a softly glowing ring; future stations are faint outlines. The four-proof row sits at the top under the candidate's name, **the same mark the employer sees**, so both sides share one picture.
- **Doubts are shown kindly:** a station with a doubt shows "One more check needed" with a plain reason ("We couldn't confirm the voice in Round 2 matched earlier steps. This often happens with poor audio.") and a button to the Challenge Room. Never "flagged" or "suspicious".
- **Moment:** after completing a step, the new pearl drops into its station.

#### 7.22 Proof Room `/p/:token/room`
- **Purpose:** the candidate completes the recorded proofs in one calm session.
- **Layout:** full-screen, one task at a time, progress as small pearls at the top.
- **Steps and signatures:**
  1. **"Tuning"** (device check): the camera view with an **oval framing guide**, a **light meter** (too dark / good / too bright), a **mic level meter**, and a network check. Each turns into a pearl when good. This reduces low-quality recordings, the main cause of false doubts.
  2. **"Anchor"** (identity anchor), in three parts:
     - **Choose a card:** Aadhaar or PAN, shown as two large card tiles.
     - **"The Ink Bar"** (Aadhaar only): the candidate photographs the card as it is. A preview then shows ink-black bars **brushing across the first 8 digits and the QR code**, leaving the last 4 digits. The line under it reads "Only this masked copy is saved." The candidate confirms it, or drags a bar to cover anything that was missed.
     - **Selfie video:** a short recording inside the oval guide.
  3. **"Presence"**: a random phrase appears in large serif type ("Copper lanterns cross the quiet harbour."), the candidate reads it aloud; then a prompt to turn their head left and right, guided by an arrow along the oval.
  4. **"Screening"**: one recorded question at a time, with visible thinking time ("30 seconds to think, up to 2 minutes to answer"), a re-record option once per question, and the question text always visible.
  5. **"Sealed"**: a summary of what was recorded and a seal press: "Your data is deleted 30 days after your application closes." Once the case closes, the exact date appears here and in Your Data. If the candidate accepts an offer with a later joining date, a line explains the Day One Capsule.
- **Moment:** the final seal press.
- **Resilience:** recordings upload in chunks with resume; if the connection drops, the step resumes.

#### 7.23 Challenge Room `/p/:token/doubt/:id`
- **Purpose:** let the candidate resolve a doubt fairly.
- **Signature: "Three Doors".** The candidate sees the reason in plain words, then **three doors** (choices) with effort shown:
  1. **Re-record** a short presence and identity check (about 3 minutes)
  2. **Book a live call** with a person (pick a time slot)
  3. **Explain** in writing, optionally with a document (e.g. "I had a cold in Round 2")
- The recruiter can limit which doors are offered (§8.8). A deadline is shown in mono with the time zone.
- **Moment:** choosing a door makes the other two fade back.

#### 7.24 Offer view `/p/:token/offer`
- The signed letter with its seal and a **"Verify this offer"** button that opens Seal Check with the code pre-filled. The safety line about payments is repeated.

#### 7.25 Your Data `/p/:token/data`
- **Purpose:** the candidate's data rights.
- **Signature: "The Inventory".** A list of every item stored about them (recordings, ID card copy, images, transcripts, match results; ratings excluded), each with a **30-day deletion ruler**. While the case is open, the ruler reads "Countdown starts when your application closes". While waiting to join, items due for slim-down show that date, and the **Day One Capsule** appears as a small sealed box listing exactly what it holds. After close, it shows the days remaining and the exact date. The Aadhaar item shows the masked copy itself, so the candidate can see what was saved. Actions: download a copy (ZIP), request deletion (done within 24 hours), withdraw consent (with a clear explanation that the application then stops).

---

## 8. Feature specifications

### 8.1 Employer verification and signing
- **Domain verification:** the owner adds a DNS TXT record (`aphrodite-verify=<token>`) **or** confirms via a link sent to an address at that domain (for small companies without DNS access). Status: unverified → pending → verified. Re-checked every 30 days.
- **Signing:** each workspace has an **Ed25519** key pair. Private keys are encrypted at rest with a server key (`SIGNING_MASTER_KEY` env). Every invite and offer gets a **seal**: a signed payload `{type, workspace_id, domain, case_ref, issued_at, doc_hash}`. The payload holds **no personal data**, so a seal can still be verified after the 30-day deletion. Candidate initials are stored separately and deleted with the case; Seal Check then shows "Candidate details removed after 30 days".
- **Seal code:** a short base32 code (e.g. `NW7K-4QPM-2XRA`) stored server-side, pointing to the seal; the QR links to `/seal?c=<code>`.
- **Verification:** `GET /seal/:code` checks the signature, workspace verification status and withdrawal.
- **Lookalike warning:** compare the verified domain with a list of the top 500 Indian and global employer domains using edit distance and confusable characters (Unicode homoglyphs). Show a warning when close but not equal. **Limit:** a scammer can still verify their own unrelated domain. Seal Check therefore always shows the domain prominently and the "never pay" line.

### 8.2 Consent
- Reuses `hiring/consent.py`. Consent records: notice version, items consented to, timestamp, IP country, method.
- **Required before any capture.** Withdrawal stops processing and schedules deletion.
- Optional fairness information (device, self-described group) is separate and never required.

### 8.3 Proof Recipe engine
- A recipe is JSON: steps, each with blocks, each block mapping to a proof and a strength.
- Block types: `identity_anchor`, `presence_phrase`, `presence_headturn`, `screening_question`, `work_sample`, `live_interview`, `reference`, `day_one_check`.
- Time estimates per block feed the burden meter.
- Strength per proof: `none | light | standard | strict` (e.g. Identity strict = anchor + match at every interview + Day One).

### 8.4 Identity anchor
- **Accepted documents:** Aadhaar card or PAN card. Nothing else in v1.
- **Candidates upload the card as it is,** with the number visible. They don't need DigiLocker or a masking app.
- Capture: card photo + selfie video in the Proof Room.
- **Face match:** card photo ↔ selfie ↔ later stages, using the existing `hiring/embeddings.py` and `matching.py`. Card photos are often small or old, so a weak match asks for a retake or a live check. It never raises a doubt from poor quality alone.
- **ID checks (v1):** image quality, AI-image examiner and file metadata. These do **not** prove the card is genuine.
- **Not in v1:** confirming the card with its issuer (UIDAI or the Income Tax Department).

#### Automatic Aadhaar masking (`hiring/id_masking.py`)
**Why:** sources on current rules say private companies shouldn't keep copies of Aadhaar cards showing the full number. Masking on our side keeps the candidate's task simple while the full number is never saved.

**Order of work, all in memory:**
1. Receive the image. **The unmasked file must never touch disk:** read it with a size cap and no temporary-file spooling (FastAPI's default upload handling can spool large files to disk, so this route needs its own handling).
2. Run the AI-image and metadata checks on the original.
3. Find the number with OCR (`rapidocr-onnxruntime`, confirm licence): 12-digit groups, checked with the Verhoeff checksum that Aadhaar numbers use. Also find 16-digit Virtual IDs.
4. Find QR codes (OpenCV `QRCodeDetector`, plus the OCR layout as a backup). **QR codes carry personal data, so they are always covered.**
5. Paint solid black over the **first 8 digits of every copy of the number** (front and back can both show it), any Virtual ID and every QR code.
6. **Verify:** run OCR again on the masked image. If a full number can still be read, the mask has failed.
7. Show the masked preview. The candidate confirms it, or draws extra bars, and the check in step 6 runs again.
8. Save **only the masked image** and the last 4 digits. Discard the original.

**If masking can't be verified** (blurry, glare, unusual layout): ask for a retake. After two failed tries, the candidate can place the bars by hand and confirm, and the case is marked for a recruiter to check the masked copy. They can also switch to PAN. **Nothing unconfirmed is ever saved.**

**Never** put the number in logs, error reports, the database, API responses or LLM prompts. OCR text is thrown away after masking.

#### PAN card
- Save the card image; show only the last 4 characters of the PAN in the interface.
- Check the PAN format (5 letters, 4 digits, 1 letter). A correct format doesn't prove the card is real.

#### Choice and legal check
- Both options have equal weight on screen. Aadhaar is never compulsory.
- **Before real use, a lawyer must confirm** whether keeping even a masked Aadhaar copy is allowed, and whether UIDAI registration or its offline verification method (signed QR or XML) is required. If a masked copy isn't allowed, the fallback is to keep only the cropped face photo and the match result.

### 8.5 Presence checks
- Random phrase (from a 2,000-word list, four words, generated per session) + head-turn prompt.
- Checks: Whisper transcript matches the phrase (word error tolerance), face present through the turn, landmark yaw changes in the prompted direction, deepfake and synthetic-voice sensors (reuse).
- **Limit:** a virtual camera or real-time face swap may pass. Presence is one proof among four, and human interviews and Day One add independent checks.

### 8.6 Claim Map
- Résumé upload (PDF or DOCX) → text extraction (`pypdf`, `python-docx`).
- LLM extracts **claims** with a type (skill, project, role, achievement, credential), the source sentence and suggested links to role requirements. The résumé is wrapped as untrusted data in the prompt.
- LLM suggests 1–2 questions per claim with a three-rung depth ladder.
- **Nothing is used until a recruiter approves it.** The LLM never scores the candidate.
- After interviews, transcripts are linked to claims by matching the question timestamps the interviewer tapped in the Prompter, plus keyword search.

### 8.7 Doubt engine
Deterministic rules turn sensor results into doubts. Each doubt has a type, the proof it affects, the evidence, and which challenge doors are allowed.

| Sensor result | Doubt type | Proof | Allowed challenges |
|---|---|---|---|
| Face mismatch between stages | `identity_face_mismatch` | Identity | Re-record, Live call |
| Voice mismatch between stages | `identity_voice_mismatch` | Identity | Re-record, Live call, Explain |
| ID ↔ selfie no match | `identity_anchor_mismatch` | Identity | Re-record anchor, Live call |
| Same face or voice in another case | `identity_shared` | Identity | Live call |
| Presence phrase not spoken / head-turn failed | `presence_failed` | Presence | Re-record |
| Visual or voice detector flagged | `presence_synthetic` | Presence | Re-record, Live call |
| Interviewer reports a concern | `human_concern` | Any | Any |
| Claim contradicted | `ability_contradiction` | Ability | Explain, Live call |
| Day One mismatch | `handover_mismatch` | Handover | In-person check |

- **Low-quality input never raises an identity doubt.** It raises a `quality_retake` request instead, shown to the candidate as a simple retake.
- Doubts are deduplicated per case and type.

### 8.8 Challenges
- Types: `rerecord_presence`, `rerecord_anchor`, `live_call`, `explanation`, `in_person`.
- Each has a deadline (default 72 hours), reminders at 24 hours left, and an outcome.
- A live call produces a new recording evidence item, which runs through the same sensors.

### 8.9 Identity matching
- Reuses `embeddings.py`, `matching.py`, quality gates, speaker clustering and the doppelganger search.
- Changes: every new evidence item is matched against the **identity anchor** first, then the previous stage. Thresholds stay in `config.yaml` under `hiring.thresholds` and must be calibrated (§14).

### 8.10 Interview kits and sealed ratings
- Kits are built from approved claims assigned to that interview, plus the role rubric.
- Rubric: per requirement, a 1–4 scale with a written anchor for each score.
- Ratings are stored with `sealed=true` until the Decision Room reveal; the API refuses to return other interviewers' ratings before the reveal.

### 8.11 Decisions
- Decision record: outcome, reason, decided by, ledger snapshot (JSON), ratings snapshot.
- Hire is blocked while any proof is In doubt.
- Decisions can be amended with a new record; the old one stays in the audit log.

### 8.12 Offers
- Every offer has a **joining date** (it drives Day One and the closing rules in §8.16).
- Offer letter (rich text template) → PDF (reuse fpdf2 export) → hash → seal.
- Candidate accepts in Passage; acceptance is recorded with timestamp.

### 8.13 Day One
- The candidate opens a Day One link (or IT captures in person) → short selfie video with a presence phrase → match against anchor and interview stages.

### 8.14 Notifications
- Email for invites, challenges, reminders, offers (dev: printed to console and shown in a local inbox page; production: SMTP setting).
- In-app: Today docket and Passage.

### 8.15 Accessibility and alternatives
- Every camera or microphone step has an **alternative path** requested by the candidate and approved by a recruiter (e.g. a live call with a person instead of recorded steps).
- Captions on all recorded questions; full keyboard use; screen reader labels; no time pressure without a visible timer and an extension request.

### 8.16 Retention and deletion
**Rules:** all of a candidate's personal data is deleted **30 days after their case closes**. It isn't configurable. Data that's no longer needed is deleted sooner.

**When a case closes:**
| Situation | Closes |
|---|---|
| Not hired | When the decision is recorded |
| Candidate withdraws, or declines the offer | Immediately |
| Hired | When the Day One check is complete |
| Hired, but Day One never completed | 7 days after the joining date on the offer |
| No activity for 30 days (no accepted offer waiting for a joining date) | Automatically, with a reminder to both sides 7 days before |

#### Waiting to join: the "Day One Capsule"
Notice periods can be 60–90 days, and Day One needs something to compare against. Keeping a whole case that long isn't necessary.

**30 days after the offer is accepted** (if the candidate hasn't joined yet), the case is **slimmed to a capsule**:

| Kept in the capsule until the case closes | Deleted at slim-down |
|---|---|
| Candidate name and email, passage token | All recordings, other frames and selfie video |
| One anchor selfie still and one best interview frame | ID card images and last-4 digits |
| Anchor face and voice embeddings | Résumé, transcripts, comparisons, claims, questions |
| Proof states, and doubt outcomes without their evidence | Doubt evidence, challenge replies, ratings, notes, decision reasons |
| The signed offer, joining date and consent record | |

- If the joining date is within 30 days of acceptance, no slim-down is needed.
- **Joining dates can be at most 120 days after acceptance.** Extending one needs the candidate's agreement and stays within that limit.
- The capsule is deleted 30 days after the case closes, like any other case data.
- If a doubt is open when the slim-down is due (one raised after the hire decision), it must be settled within 14 days, and the slim-down then runs.
- The Charter, consent screen and Your Data page explain the capsule in plain words.

**Sooner than all of the above:** if the candidate withdraws consent or asks for deletion, delete within 24 hours.

**Deleted at the end:** recordings, frames, ID card images and last-4 digits, selfies, résumé, transcripts, face and voice embeddings, comparisons, claims, questions, doubts and challenge replies, ratings, notes, decision reasons, offer PDFs, candidate name and email, and passage tokens. Studio and Passage tell users to download anything they need, such as their offer letter, before the deletion date.

**Kept, with no personal data:**
- anonymous counts for Insights (`insight_events`), so trends still work after cases are deleted
- the audit log, reduced to case reference, action type and date
- seal records (code, employer, document type, document hash, status), so an offer can still be verified

The daily job handles both slim-downs and deletions by reusing the existing retention loop. It also removes backups and temporary files, and its tests prove nothing that should be gone is left behind.

### 8.17 Audit log
- Every view of evidence, every state change, every decision. Immutable (append-only table), shown per case.

### 8.18 Sample mode
- A full sample workspace (Northwind Labs), three roles, eight candidates in different states, including: clean hire, resolved voice doubt (gold seam), unresolved doubt, shared-identity pair, stuck candidate. All faces are code-generated contour portraits; no real people. Clearly labelled "Sample workspace".

---

## 9. Data model

New migration `003_hiring_system.sql`. Existing tables from `002_hiring.sql` are migrated where noted.

```sql
-- Tenancy and people
workspaces (id, name, domain, domain_status, verify_token, logo_path,
            signing_pubkey, signing_privkey_enc, created_at)
users (id, email, name, created_at, last_seen_at)
memberships (workspace_id, user_id, role)            -- owner|recruiter|interviewer|manager
sessions (id, user_id, token_hash, expires_at)
magic_links (id, email, token_hash, expires_at, used_at)

-- Roles and recipes
roles (id, workspace_id, title, team, location_policy, status,
       requirements_json, recipe_json, target_days_per_stage, created_at)

-- Cases (replaces candidates)
cases (id, workspace_id, role_id, ref, candidate_name, candidate_email,
       resume_path, stage, proof_state_json, passage_token_hash,
       consent_id, delete_after, created_at, closed_at)

-- Evidence (replaces candidate_stages)
id_documents (id, case_id, type,                      -- aadhaar|pan
              masked_image_path, last4, mask_method,  -- auto|manual
              mask_verified, created_at)              -- never the full Aadhaar number
evidence (id, case_id, kind, label, proof, step, scan_id, media_path,
          quality_json, detectors_json, speaker_turns_json, captured_at,
          captured_by, delete_after, created_at)

-- Existing, kept and re-pointed to case_id / evidence_id
embeddings (...), comparisons (...)

-- Doubts and challenges (doppelganger_alerts migrate into doubts)
doubts (id, case_id, type, proof, status, raised_by, evidence_ids_json,
        allowed_challenges_json, reason, resolution_note, resolved_by,
        created_at, resolved_at)
challenges (id, doubt_id, type, status, deadline, response_text,
            response_evidence_id, created_at, responded_at)

-- Ability
claims (id, case_id, type, text, source_sentence, requirement_ids_json,
        status, approved_by, created_at)
questions (id, claim_id, text, ladder_json, interview_id)
interviews (id, case_id, step, interviewer_ids_json, scheduled_at,
            recording_evidence_id, status)
ladder_marks (id, interview_id, question_id, rung, marked_at)
ratings (id, interview_id, user_id, scores_json, recommendation, notes,
         sealed, submitted_at)

-- Decisions and offers
decisions (id, case_id, outcome, reason, decided_by, ledger_snapshot_json,
           ratings_snapshot_json, created_at)
seals (id, workspace_id, code, type, payload_json, signature, doc_hash,
       status, issued_at, withdrawn_at)
offers (id, case_id, seal_id, pdf_path, joining_date, accepted_at)
-- cases also has: slim_due_at, slimmed_at

-- Governance
consents (...)                                        -- existing, extended with items_json
audit_log (id, workspace_id, case_id, actor, action, target, detail_json, at)
fairness_info (case_id, device, connection, self_described_json)  -- optional, separate
insight_events (workspace_id, day, event, stage, sensor, outcome, device, connection, count)
                                                      -- anonymous; survives deletion
```

**Migration from current tables:** `candidates → cases`, `candidate_stages → evidence`, `doppelganger_alerts → doubts (identity_shared)`, `candidate_responses → challenges (explanation)`. A one-time script moves existing rows into a "Legacy" workspace.

---

## 10. API

All Studio endpoints require a session and check workspace membership and role. Passage endpoints use the case's `passage_token`. Errors keep the existing `{error: {code, message, hint}}` shape.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/magic-link`, `POST /auth/verify`, `POST /auth/signout`, `GET /me` |
| Workspace | `GET/PATCH /workspace`, `POST /workspace/domain/verify`, `GET/POST/PATCH /workspace/members` |
| Roles | `GET/POST /roles`, `GET/PATCH /roles/:id`, `GET /roles/:id/river`, `GET /recipe-templates` |
| Cases | `POST /roles/:id/invites` (creates case + signed invite), `GET /cases/:id`, `PATCH /cases/:id/stage`, `DELETE /cases/:id` |
| ID | `POST /p/:token/id/mask` (returns masked preview, saves nothing), `POST /p/:token/id/confirm` (saves the masked copy only) |
| Evidence | `POST /cases/:id/evidence` (upload), `GET /evidence/:id`, `GET /evidence/:id/media/:kind` |
| Claims | `POST /cases/:id/resume`, `POST /cases/:id/claims/extract`, `PATCH /claims/:id`, `POST /claims/:id/questions` |
| Interviews | `POST /cases/:id/interviews`, `GET /interviews/:id/kit`, `POST /interviews/:id/marks`, `POST /interviews/:id/recording`, `POST /interviews/:id/rating` |
| Doubts | `GET /doubts`, `GET /doubts/:id`, `POST /doubts/:id/challenge`, `POST /doubts/:id/resolve`, `POST /doubts/:id/dismiss`, `POST /doubts/:id/unresolve` |
| Decisions | `POST /cases/:id/reveal`, `POST /cases/:id/decision` |
| Offers | `POST /cases/:id/offer`, `POST /offers/:id/withdraw` |
| Day One | `POST /cases/:id/day-one` |
| Today and insights | `GET /studio/today`, `GET /studio/insights?days=90` |
| Passage | `GET /p/:token`, `POST /p/:token/consent`, `POST /p/:token/room/:step` (chunked upload), `GET /p/:token/journey`, `POST /p/:token/doubts/:id/respond`, `POST /p/:token/offer/accept`, `GET /p/:token/data`, `POST /p/:token/data/delete`, `POST /p/:token/accommodation` |
| Public | `GET /seal/:code`, `GET /charter/:workspace` |
| Lab (existing) | `/analyze`, `/history`, `/media`, `/heatmap` (unchanged) |

Long jobs (sensors, Whisper, claim extraction) reuse the existing worker queue and SSE events, with new event stages per job type.

---

## 11. Architecture and infrastructure

```mermaid
flowchart LR
    subgraph Web["Frontend (React + Vite)"]
        Studio
        Passage
        Public
        Lab
    end
    subgraph API["FastAPI"]
        Auth[Auth + permissions]
        Hiring[Cases, roles, doubts,\ndecisions, seals]
        Sensors[Sensor jobs\nexisting detection engine]
        LLM[LLM chain\nclaims + questions]
        Jobs[Worker queue + SSE]
        Retain[Retention + audit]
    end
    DB[(SQLite → Postgres-ready)]
    Files[(Media storage)]
    Web --> API
    Hiring --> Jobs --> Sensors
    Hiring --> LLM
    API --> DB
    API --> Files
```

- **Auth:** email magic links (Studio), hashed session tokens in HTTP-only cookies; Passage uses a long random token per case, stored hashed, revocable.
- **Permissions:** one dependency (`require_role(...)`) on every Studio route; tests check each route rejects the wrong role.
- **Recording in the browser:** `MediaRecorder` (WebM/Opus), chunked upload (5 MB chunks) with resume, converted by ffmpeg on the server.
- **Language:** English only. No translation layer in v1.
- **Deployment:** decided after the app is complete. Until then, run locally with Docker Compose and avoid anything tied to one host.
- **ID masking:** the unmasked upload is held in memory only. Until the candidate confirms, the preview lives in memory with a short expiry.
- **Database:** stay on SQLite for v1; write SQL that also runs on Postgres; add a `DATABASE_URL` switch later.
- **Storage:** local `data/` folder (as now); a storage interface so S3-compatible storage can be added later.
- **Email:** an `EmailSender` interface; dev implementation writes to the console and a `/dev/inbox` page.
- **Security:** rate limits on auth and Seal Check, CSRF protection on cookie routes, size limits as now, the existing SSRF guard for any URL fetch.
- **Frontend state:** TanStack Query as now; Passage keeps Proof Room progress in memory and resumes from the server on reload.

---

## 12. What happens to the current code

| Current | Becomes |
|---|---|
| Detection engine (`detectors/`, `forensics/`, `pipeline/`) | **Sensors.** Unchanged, called by evidence jobs |
| `/analyze`, Report, History, Observatory pages | **Detection Lab** at `/lab` |
| `hiring/embeddings.py`, `matching.py` | Identity matching (kept, anchor-first matching added) |
| `hiring/candidate_fusion.py` | Replaced by the **proof state engine** + **doubt engine** (rules reused where they fit) |
| `hiring/consent.py` | Kept and extended |
| `hiring/playbook.py`, `report.py` | Become doubt explanations and the case PDF export |
| Doppelganger search | Raises `identity_shared` doubts |
| `HiringBoardPage`, `HiringObservatoryPage`, `AlertsPage`, `NewCandidatePage` | **Retired**; replaced by River, Insights, Doubt Desk, invites |
| `CandidateCasePage` | Replaced by **The Ledger** |
| `ComparePage` / `Mirror`, `SimilarityGauge`, `SwipeCompare` | Kept inside the **Exhibit viewer** |
| `IdentityThread`, `ThreadSegment`, `PearlBead` | Kept as the identity line in the **Case Timeline**; `PearlBead` grows into the proof glyph |
| `SpeakerRibbon`, `PassportStamp`, `RefereeCard`, `ConsentSeal` | Kept inside Exhibits, Proof Room and Invite Landing |
| `Constellation` | Moves into Doubt Desk for `identity_shared` doubts |
| `FunnelLoom` | Ideas reused in **The Delta** |
| `Brief` | Becomes the case PDF export |
| Current nav | Replaced by Studio rail; Lab linked from Landing |

---

## 13. Build phases

Each phase ends with a demo that works end to end in sample mode **and** with real data.

| Phase | Backend | Frontend | Demo at the end |
|---|---|---|---|
| **P0 · Foundations** | Auth (magic links), workspaces, memberships, permissions, migration 003 + legacy migration, audit log, email interface | App shell: Landing, Studio rail, Passage shell, Lab move, proof glyph component, new tokens, sample workspace data | Sign in, see empty Today, Lab still works |
| **P1 · Roles, seals, invites** | Roles + recipes, templates, signing keys, seals, domain verification, invites | Role Atlas, Recipe Composer with burden meter, Seal Check, Invite Landing with consent, Charter | Create a role, invite a candidate, candidate verifies the seal and consents |
| **P2 · Proof Room** | Chunked upload, evidence model, presence checks, identity anchor, **automatic Aadhaar masking + PAN**, sensor jobs on evidence, proof state engine, **retention job (30-day deletion)** | Proof Room (Tuning, Anchor with Ink Bar, Presence, Screening, Sealed), Passage path, The Ledger v1 (pillars) | Candidate completes Proof Room; only a masked Aadhaar copy is saved; recruiter sees Presence and Identity pillars fill |
| **P3 · Ability** | Résumé parsing, claim extraction, questions, interviews, ladder marks, recording upload, identity match per interview | Claim Map (marginalia), Prompter (Before/During/After), Exhibit viewer, River | Claims approved, interview run with depth ladder, recording matched to anchor |
| **P4 · Doubts** | Doubt engine, challenges, deadlines, reminders, doppelganger → doubts, sensor reliability stats | Doubt Desk (resolution path), Challenge Room (three doors), kintsugi seams in Ledger and Passage, Today docket | A voice doubt raised, challenged, answered and resolved with a gold seam |
| **P5 · Decision to Day One** | Sealed ratings, reveal, decisions, offers + PDF + seal, Day One, case closing rules, Day One Capsule slim-down, deletion of all personal data | Decision Room (sealed reveal), Offer Composer, Offer view, Handover Gate, Your Data | Full journey from invite to Day One on one candidate |
| **P6 · Insights** | Insights queries, fairness splits, burden stats | Insights (Delta, Doubt Lifecycle, Sensor Report Card, Fairness Lens, Burden), Day Dial on Today | Insights show sample and real data correctly |
| **P7 · Hardening** | 20-volunteer calibration (§14.2), security review, rate limits, accessibility audit, docs | Accessibility fixes, visual baselines both themes, onboarding tour | Whole app complete; **then choose deployment** |

**Retention starts early:** the 30-day deletion job is built in P2, the first phase that stores candidate data. The Day One Capsule is added in P5, when offers exist.

**Suggested order of review with you:** end of P1 (does the two-sided seal idea land?), end of P2 (does the Proof Room feel calm?), end of P4 (does the doubt flow feel fair?).

---

## 14. Testing, calibration and fairness

### 14.1 Automated tests
| Area | Tests |
|---|---|
| Permissions | Every Studio route rejects wrong roles and other workspaces |
| Seals | Valid, altered payload, wrong key, withdrawn, unknown code, lookalike domains |
| Proof engine | Table-driven tests for every state transition |
| Doubt engine | Each sensor result maps to the right doubt; low quality never raises identity doubts; deduplication |
| Sealed ratings | API never returns other ratings before reveal |
| Hire guard | Hire blocked while any proof is In doubt |
| Retention | Every close rule starts the countdown correctly; at day 30 no personal data remains in database or files; slim-down leaves only the capsule items and Day One still works from them; joining dates beyond 120 days are refused; anonymous counts and seal verification still work |
| Aadhaar masking | Test cards made with dummy numbers (never real cards): front, back, tilted, glare, low light, two number copies, QR codes; a failed mask is never saved; the full number appears nowhere on disk, in the database or in logs |
| Passage | Token revocation; consent required before upload; chunk resume |
| LLM | Résumé injection text does not change instructions; nothing used without approval |
| E2E (Playwright) | Two browser contexts (recruiter + candidate) run the full journey in sample mode |

### 14.2 Calibration study (P7, 20 volunteers)
- **20 consenting volunteers**, each recording **3 sessions** on different days, using different devices and lighting where possible. Add a few deliberate swaps between people.
- Recruit a varied mix (skin tones, genders, accents, phones and laptops, good and poor connections).
- This gives **60 same-person session pairs** (3 per person) and **190 different-person pairs**.
- **Split the people:** set thresholds using 14 volunteers, then check them on the other 6, whose recordings weren't used for tuning.
- Use the results to set **starting thresholds** and find clear failures (low light, phone webcams, poor audio).
- Volunteers follow the same **30-day deletion rule**. Finish the analysis within that window and keep only anonymous similarity scores. Re-testing after a model change needs new recordings and new consent.
- **Volunteers don't need to share real ID cards.** Use a printed mock card with their photo for the card-to-selfie match.

**What 20 people still can't tell us:**
- Accuracy can only be estimated roughly. Even **zero** false doubts in all 60 same-person pairs would still be consistent with a true rate of about **5%**, and probably higher, because the pairs come from only 20 people. The 6-person check alone (18 pairs) is much weaker.
- The groups are too small to compare error rates between them reliably. A failure seen in one group is worth investigating, but seeing none doesn't show the system is fair.
- So thresholds are labelled **provisional**, the app and its documents **make no accuracy claims**, and every identity doubt keeps human review and a challenge option. A larger study is needed before real hiring use.

### 14.3 Ongoing fairness
- The Fairness Lens (§7.18) watches live rates.
- Any sensor with a dismissal rate above 40% over 90 days shows a warning on its Report Card and in the Doubt Desk.

---

## 15. Legal and ethical requirements

- **India DPDP Act:** consent before processing, clear purpose, deletion when the purpose ends, a way to withdraw. Biometric-like data (face and voice embeddings) handled with extra care.
- **Aadhaar:** secondary sources and a 2022 government (PIB) release say unlicensed private organisations shouldn't collect or keep Aadhaar copies, and newer registration and verification rules were reported from December 2025. We mask before saving (§8.4), but **masking alone may not make storage lawful**. Get legal advice before collecting any real Aadhaar card. Use dummy cards during development.
- **EU AI Act (if used for EU hiring):** AI used in recruitment is treated as high-risk; human oversight and informing candidates are required, and emotion recognition at work is banned. Sources disagree on the exact dates obligations start, so check the official text before EU use.
- **Human decision:** no automated rejections anywhere in the system.
- **Transparency:** the Charter and Passage show what is measured.
- **Accessibility:** alternatives for every recorded step.
- **Legal review needed before real deployment.** This plan is not legal advice.

---

## 16. Risks

| Risk | Mitigation |
|---|---|
| Scope is large | Phases each deliver a demo; sample mode keeps the product showable at every stage |
| Candidates drop out because of extra steps | Burden meter, recipes per role, Proof Room under 15 minutes by default |
| Sensors raise false doubts | Quality gates, challenges, dismissal tracking, Fairness Lens, calibration |
| Virtual camera or live face swap passes Presence | Four proofs, human interviews, Day One; never rely on one sensor |
| Scammer verifies a lookalike domain | Domain shown prominently, lookalike warning, "never pay" line |
| LLM produces bad claims or questions | Recruiter approval required; LLM never scores |
| Aadhaar masking misses a number or QR code | Verify by re-running OCR, candidate confirms the preview, retake or manual bars, never save an unconfirmed copy |
| Keeping even a masked Aadhaar copy may not be allowed | Legal check before real use; PAN offered equally; fallback keeps only the face crop and match result |
| Thresholds tuned on only 20 people | Label them provisional, make no accuracy claims, keep human review on every doubt |
| Data breach of recordings | Encryption at rest for keys, short retention, audit log, minimal access |
| Legal exposure | Human decisions, consent, transparency, legal review before production |
