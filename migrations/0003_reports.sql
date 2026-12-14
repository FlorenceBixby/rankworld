CREATE TABLE IF NOT EXISTS reports (
  id          TEXT PRIMARY KEY,
  bracket_id  TEXT NOT NULL,
  session     TEXT NOT NULL,
  reason      TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_bracket ON reports (bracket_id, created_at DESC);
-- Auto-hide brackets with 5+ reports
CREATE INDEX IF NOT EXISTS idx_reports_count ON reports (bracket_id);
