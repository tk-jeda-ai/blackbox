-- BlackBox — SQLite schema. Canonical store for the local Node backend.
-- All JSON-typed columns hold a JSON string (TEXT). Booleans are 0/1 INTEGER.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS projects (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  target_url    TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  seeded        INTEGER NOT NULL DEFAULT 0,
  requires_auth INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS knowledge_items (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,              -- 'feature' | 'usecase'
  title      TEXT NOT NULL,
  detail     TEXT NOT NULL,
  included    INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS test_cases (
  id                TEXT PRIMARY KEY,
  project_id        TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title             TEXT NOT NULL,
  steps_json        TEXT NOT NULL DEFAULT '[]',
  acceptance_json   TEXT NOT NULL DEFAULT '[]',
  priority          TEXT NOT NULL DEFAULT 'medium',   -- 'high' | 'medium' | 'low'
  assignee_type     TEXT NOT NULL DEFAULT 'ai',       -- 'ai' | 'human'
  assignee_name     TEXT NOT NULL DEFAULT '',
  status            TEXT NOT NULL DEFAULT 'queued',    -- CaseStatus
  confidence        REAL,
  reasons_json      TEXT NOT NULL DEFAULT '[]',
  human_brief       TEXT,
  escalation_reason TEXT,                              -- EscalationReason
  screenshot        TEXT,
  actions_json      TEXT NOT NULL DEFAULT '[]',
  expected_outcome  TEXT,                              -- 'pass' | 'fail' | 'needs_human'
  position          INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_cases_project ON test_cases(project_id, position);

CREATE TABLE IF NOT EXISTS runs (
  id            TEXT PRIMARY KEY,
  project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'created',       -- RunStatus
  auth_mode     TEXT NOT NULL DEFAULT 'none',          -- AuthMode
  credential_id TEXT,
  seq_counter   INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_runs_project ON runs(project_id, created_at);

CREATE TABLE IF NOT EXISTS results (
  id                TEXT PRIMARY KEY,
  run_id            TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  case_id           TEXT NOT NULL,
  verdict           TEXT NOT NULL,                     -- 'pass' | 'fail' | 'escalate'
  confidence        REAL,
  reasons_json      TEXT NOT NULL DEFAULT '[]',
  human_brief       TEXT,
  escalation_reason TEXT,
  screenshot        TEXT,
  created_at        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_results_run ON results(run_id);

CREATE TABLE IF NOT EXISTS audit_events (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  ts         TEXT NOT NULL,
  kind       TEXT NOT NULL,                            -- AuditEvent['kind']
  case_id    TEXT,
  text       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_project ON audit_events(project_id, ts);

CREATE TABLE IF NOT EXISTS credentials (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  label      TEXT NOT NULL,
  username   TEXT NOT NULL,
  ciphertext TEXT NOT NULL,                            -- AES-256-GCM, never returned
  login_url  TEXT,
  active     INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_credentials_project ON credentials(project_id);
