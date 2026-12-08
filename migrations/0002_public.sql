-- 0002_public.sql
-- Chuyển sang chế độ công khai: bỏ email người dùng, dùng client_id ẩn danh.
-- Bảng jobs/quota đang rỗng nên tạo lại là an toàn.

DROP TABLE IF EXISTS jobs;
DROP TABLE IF EXISTS quota;

CREATE TABLE jobs (
  id          TEXT PRIMARY KEY,
  client_id   TEXT NOT NULL,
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

CREATE INDEX idx_jobs_client  ON jobs (client_id, created_at DESC);
CREATE INDEX idx_jobs_expires ON jobs (expires_at);

-- Bộ đếm lượt dùng toàn server, reset theo ngày UTC.
CREATE TABLE daily_counter (
  day  TEXT NOT NULL,
  grp  TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, grp)
);
