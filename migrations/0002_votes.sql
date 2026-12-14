-- One vote per session per matchup
CREATE TABLE IF NOT EXISTS votes (
  bracket_id  TEXT NOT NULL,
  session     TEXT NOT NULL,
  side        TEXT NOT NULL,  -- 'left' | 'right' | 'finals'
  round       INTEGER NOT NULL,
  match_idx   INTEGER NOT NULL,
  winner_id   TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (bracket_id, session, side, round, match_idx)
);
