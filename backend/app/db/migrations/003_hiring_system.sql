-- Aphrodite Master Hiring System Schema (P0 - P7)

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  domain_status TEXT NOT NULL DEFAULT 'unverified',
  verify_token TEXT,
  verified_at TEXT,
  signing_pubkey TEXT NOT NULL,
  signing_privkey_enc TEXT NOT NULL,
  charter_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT
);

CREATE TABLE IF NOT EXISTS memberships (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);

CREATE TABLE IF NOT EXISTS magic_links (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dev_emails (
  id TEXT PRIMARY KEY,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  link_url TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  team TEXT NOT NULL DEFAULT 'Engineering',
  location_policy TEXT NOT NULL DEFAULT 'Remote',
  status TEXT NOT NULL DEFAULT 'open',
  requirements_json TEXT NOT NULL DEFAULT '[]',
  recipe_json TEXT NOT NULL DEFAULT '{}',
  target_days_per_stage INTEGER NOT NULL DEFAULT 5,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_roles_ws ON roles(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  ref TEXT UNIQUE NOT NULL,
  candidate_name TEXT NOT NULL,
  candidate_email TEXT NOT NULL,
  resume_path TEXT,
  stage TEXT NOT NULL DEFAULT 'invited',
  proof_state_json TEXT NOT NULL DEFAULT '{"presence":"open","identity":"open","ability":"open","handover":"open"}',
  passage_token_hash TEXT UNIQUE,
  consent_id TEXT,
  slim_due_at TEXT,
  slimmed_at TEXT,
  delete_after TEXT,
  created_at TEXT NOT NULL,
  closed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_cases_ws ON cases(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cases_role ON cases(role_id, created_at DESC);

CREATE TABLE IF NOT EXISTS id_documents (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  masked_image_path TEXT,
  last4 TEXT NOT NULL,
  mask_method TEXT NOT NULL DEFAULT 'auto',
  mask_verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS evidence (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  proof TEXT NOT NULL,
  step TEXT NOT NULL,
  scan_id TEXT,
  media_path TEXT,
  quality_json TEXT NOT NULL DEFAULT '{}',
  detectors_json TEXT NOT NULL DEFAULT '[]',
  speaker_turns_json TEXT NOT NULL DEFAULT '[]',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  captured_at TEXT NOT NULL,
  captured_by TEXT NOT NULL,
  delete_after TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_evidence_case ON evidence(case_id, created_at ASC);

ALTER TABLE embeddings ADD COLUMN case_id TEXT;
ALTER TABLE embeddings ADD COLUMN evidence_id TEXT;
CREATE INDEX IF NOT EXISTS idx_embeddings_case ON embeddings(case_id);

ALTER TABLE comparisons ADD COLUMN case_id TEXT;
ALTER TABLE comparisons ADD COLUMN evidence_a_id TEXT;
ALTER TABLE comparisons ADD COLUMN evidence_b_id TEXT;
CREATE INDEX IF NOT EXISTS idx_comparisons_case ON comparisons(case_id);

CREATE TABLE IF NOT EXISTS case_consents (
  case_id TEXT PRIMARY KEY REFERENCES cases(id) ON DELETE CASCADE,
  method TEXT NOT NULL,
  notice_version TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  withdrawn_at TEXT,
  items_json TEXT,
  ip_country TEXT
);

ALTER TABLE audit_log ADD COLUMN workspace_id TEXT;
ALTER TABLE audit_log ADD COLUMN case_id TEXT;
ALTER TABLE audit_log ADD COLUMN target TEXT;

CREATE TABLE IF NOT EXISTS doubts (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  proof TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'RAISED',
  raised_by TEXT NOT NULL,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  allowed_challenges_json TEXT NOT NULL DEFAULT '[]',
  reason TEXT NOT NULL,
  resolution_note TEXT,
  resolved_by TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_doubts_case ON doubts(case_id, status);

CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  doubt_id TEXT NOT NULL REFERENCES doubts(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SENT',
  deadline TEXT NOT NULL,
  response_text TEXT,
  response_evidence_id TEXT,
  created_at TEXT NOT NULL,
  responded_at TEXT
);

CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  text TEXT NOT NULL,
  source_sentence TEXT NOT NULL DEFAULT '',
  requirement_ids_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  evidence_status TEXT NOT NULL DEFAULT 'untested',
  approved_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  ladder_json TEXT NOT NULL DEFAULT '[]',
  interview_id TEXT
);

CREATE TABLE IF NOT EXISTS interviews (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  step TEXT NOT NULL,
  interviewer_ids_json TEXT NOT NULL DEFAULT '[]',
  scheduled_at TEXT,
  recording_evidence_id TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ladder_marks (
  id TEXT PRIMARY KEY,
  interview_id TEXT NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  rung INTEGER NOT NULL,
  marked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ratings (
  id TEXT PRIMARY KEY,
  interview_id TEXT NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  scores_json TEXT NOT NULL DEFAULT '{}',
  recommendation TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  sealed INTEGER NOT NULL DEFAULT 1,
  submitted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS decisions (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  outcome TEXT NOT NULL,
  reason TEXT NOT NULL,
  decided_by TEXT NOT NULL,
  ledger_snapshot_json TEXT NOT NULL DEFAULT '{}',
  ratings_snapshot_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seals (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  code TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  signature TEXT NOT NULL,
  doc_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  candidate_initials TEXT,
  case_id TEXT,
  issued_at TEXT NOT NULL,
  withdrawn_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_seals_code ON seals(code);

CREATE TABLE IF NOT EXISTS offers (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  seal_id TEXT NOT NULL REFERENCES seals(id) ON DELETE CASCADE,
  pdf_path TEXT,
  body_text TEXT NOT NULL DEFAULT '',
  compensation TEXT NOT NULL DEFAULT '',
  joining_date TEXT NOT NULL,
  accepted_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fairness_info (
  case_id TEXT PRIMARY KEY REFERENCES cases(id) ON DELETE CASCADE,
  device TEXT,
  connection TEXT,
  self_described_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS insight_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  day TEXT NOT NULL,
  event TEXT NOT NULL,
  stage TEXT,
  sensor TEXT,
  outcome TEXT,
  device TEXT,
  connection TEXT,
  duration_minutes REAL,
  count INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_insight_ws_day ON insight_events(workspace_id, day);

CREATE TABLE IF NOT EXISTS accommodations (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  preferred_alternative TEXT NOT NULL DEFAULT 'live_call',
  status TEXT NOT NULL DEFAULT 'requested',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS case_embeddings (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  evidence_id TEXT NOT NULL REFERENCES evidence(id) ON DELETE CASCADE,
  modality TEXT NOT NULL,
  vector_blob BLOB NOT NULL,
  quality TEXT NOT NULL,
  frames_used INTEGER NOT NULL DEFAULT 0,
  model_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_case_embeddings_ws ON case_embeddings(case_id, modality);

CREATE TABLE IF NOT EXISTS case_comparisons (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  evidence_a_id TEXT NOT NULL REFERENCES evidence(id) ON DELETE CASCADE,
  evidence_b_id TEXT NOT NULL REFERENCES evidence(id) ON DELETE CASCADE,
  modality TEXT NOT NULL,
  similarity REAL,
  band TEXT NOT NULL,
  quality_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_case_comparisons_case ON case_comparisons(case_id);
