CREATE TABLE IF NOT EXISTS proof_room_progress (
    case_id TEXT PRIMARY KEY REFERENCES cases(id) ON DELETE CASCADE,
    started_at TEXT NOT NULL,
    submitted_at TEXT
);
