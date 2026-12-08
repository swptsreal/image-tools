-- 0001_init.sql — Quick Image Tools
-- Chỉ 2 bảng: jobs + quota. Auth do Cloudflare Access lo.

CREATE TABLE IF NOT EXISTS jobs (
  id          TEXT PRIMARY KEY,
  user_email  TEXT NOT NULL,
  tool        TEXT NOT NULL,
  params      TEXT NOT NULL DEFAULT '{}',
  status      TEXT NOT NULL CHECK (status IN ('done', 'failed')),
  input_key   TEXT,
  output_key  TEXT,
  in_bytes    INTEGER,
  out_bytes   INTEGER,
  out_format  TEXT,
  width       INTEGER,
  height      INTEGER,
  error       TEXT,
  created_at  INTEGER NOT NULL,
  finished_at INTEGER,
  expires_at  INTEGER
);

CREATE INDEX IF NOT EXISTS idx_jobs_user ON jobs (user_email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_expires ON jobs (expires_at);

CREATE TABLE IF NOT EXISTS quota (
  user_email TEXT NOT NULL,
  day        TEXT NOT NULL,
  grp        TEXT NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_email, day, grp)
);
