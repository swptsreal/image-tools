-- 0003_limits.sql
-- Hạn mức 3 tầng: toàn server theo ngày, toàn server theo tháng, và theo IP.
-- Thay bảng daily_counter bằng bảng counters tổng quát.

CREATE TABLE IF NOT EXISTS counters (
  scope  TEXT NOT NULL,          -- 'global' | 'ip'
  key    TEXT NOT NULL,          -- '2026-12-10' | '2026-12' | <hash IP+ngày>
  period TEXT NOT NULL,          -- 'day' | 'month'
  used   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (scope, key, period)
);

INSERT OR IGNORE INTO counters (scope, key, period, used)
SELECT 'global', day, 'day', used FROM daily_counter;

DROP TABLE IF EXISTS daily_counter;
