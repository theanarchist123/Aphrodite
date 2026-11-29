CREATE TABLE IF NOT EXISTS scans (
  id TEXT PRIMARY KEY,
  case_number TEXT UNIQUE NOT NULL,
  created_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  stage TEXT,
  error TEXT,
  media_type TEXT NOT NULL,
  filename TEXT NOT NULL,
  source_url TEXT,
  sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  duration_s REAL,
  face_score REAL,
  voice_score REAL,
  scam_score REAL,
  fused_score INTEGER,
  risk_tier TEXT,
  verdict TEXT,
  llm_provider TEXT,
  total_ms INTEGER,
  report_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_scans_created ON scans(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_scans_tier ON scans(risk_tier);

CREATE TABLE IF NOT EXISTS scam_hits (
  scan_id TEXT NOT NULL,
  phrase TEXT NOT NULL,
  category TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scam_hits_scan ON scam_hits(scan_id);

CREATE TABLE IF NOT EXISTS action_state (
  scan_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  done_at TEXT,
  PRIMARY KEY (scan_id, idx)
);
