-- Rankworld initial schema
-- Migration 0001: sessions + brackets

CREATE TABLE IF NOT EXISTS sessions (
  token       TEXT PRIMARY KEY,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS brackets (
  id            TEXT PRIMARY KEY,
  owner_session TEXT NOT NULL,
  title         TEXT NOT NULL,
  category      TEXT NOT NULL DEFAULT '',
  size          INTEGER NOT NULL DEFAULT 16,
  data          TEXT NOT NULL, -- JSON BracketData
  is_public     INTEGER NOT NULL DEFAULT 1,
  share_token   TEXT UNIQUE NOT NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_brackets_public  ON brackets (is_public, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_brackets_owner   ON brackets (owner_session, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);
