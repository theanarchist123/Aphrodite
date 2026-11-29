CREATE TABLE IF NOT EXISTS candidates (
  id TEXT PRIMARY KEY,
  ref TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  pipeline_stage TEXT NOT NULL DEFAULT 'Applied',
  status_json TEXT NOT NULL DEFAULT '["CONSISTENT"]',
  verdict_headline TEXT NOT NULL DEFAULT 'Consistent',
  summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decision TEXT,
  delete_after TEXT
);

CREATE INDEX IF NOT EXISTS idx_candidates_created ON candidates(created_at DESC);

CREATE TABLE IF NOT EXISTS candidate_stages (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  scan_id TEXT,
  occurred_at TEXT,
  created_at TEXT NOT NULL,
  media_type TEXT,
  face_quality TEXT,
  voice_quality TEXT,
  candidate_speech_s REAL,
  quality_json TEXT NOT NULL DEFAULT '{}',
  detectors_json TEXT NOT NULL DEFAULT '[]',
  speaker_turns_json TEXT NOT NULL DEFAULT '[]',
  selected_speaker_role TEXT NOT NULL DEFAULT 'candidate',
  frame_urls_json TEXT NOT NULL DEFAULT '[]',
  referee_name TEXT,
  referee_company TEXT,
  referee_verified INTEGER NOT NULL DEFAULT 0,
  id_last4 TEXT
);

CREATE INDEX IF NOT EXISTS idx_candidate_stages_cand ON candidate_stages(candidate_id, created_at ASC);

CREATE TABLE IF NOT EXISTS embeddings (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  stage_id TEXT NOT NULL REFERENCES candidate_stages(id) ON DELETE CASCADE,
  modality TEXT NOT NULL,
  vector_blob BLOB NOT NULL,
  quality TEXT NOT NULL,
  frames_used INTEGER,
  speech_seconds REAL,
  model_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_embeddings_cand ON embeddings(candidate_id);
CREATE INDEX IF NOT EXISTS idx_embeddings_modality ON embeddings(modality, quality);

CREATE TABLE IF NOT EXISTS comparisons (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  stage_a_id TEXT NOT NULL,
  stage_b_id TEXT NOT NULL,
  modality TEXT NOT NULL,
  similarity REAL,
  band TEXT NOT NULL,
  quality_note TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comparisons_cand ON comparisons(candidate_id);

CREATE TABLE IF NOT EXISTS doppelganger_alerts (
  id TEXT PRIMARY KEY,
  candidate_a_id TEXT NOT NULL,
  stage_a_id TEXT NOT NULL,
  candidate_b_id TEXT NOT NULL,
  stage_b_id TEXT NOT NULL,
  modality TEXT NOT NULL,
  similarity REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  note TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_alerts_cand_a ON doppelganger_alerts(candidate_a_id);
CREATE INDEX IF NOT EXISTS idx_alerts_cand_b ON doppelganger_alerts(candidate_b_id);

CREATE TABLE IF NOT EXISTS consents (
  candidate_id TEXT PRIMARY KEY REFERENCES candidates(id) ON DELETE CASCADE,
  method TEXT NOT NULL,
  notice_version TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  withdrawn_at TEXT
);

CREATE TABLE IF NOT EXISTS candidate_responses (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
  finding_id TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_responses_cand ON candidate_responses(candidate_id);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail_json TEXT,
  at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_cand ON audit_log(candidate_id, at ASC);
