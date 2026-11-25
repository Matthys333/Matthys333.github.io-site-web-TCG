import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });

export const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  username          TEXT    NOT NULL,
  username_lower    TEXT    NOT NULL UNIQUE,
  pass_hash         TEXT    NOT NULL,
  ram               INTEGER NOT NULL DEFAULT 60 CHECK (ram >= 0),
  booster_count     INTEGER NOT NULL DEFAULT 4  CHECK (booster_count >= 0),
  booster_ts        INTEGER NOT NULL,
  last_daily        INTEGER NOT NULL DEFAULT 0,
  best_quiz_streak  INTEGER NOT NULL DEFAULT 0,
  penalty_until     INTEGER NOT NULL DEFAULT 0,
  penalty_reduction REAL    NOT NULL DEFAULT 0,
  quiz_day          TEXT    NOT NULL DEFAULT '',
  quiz_day_ram      INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS collection (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id TEXT    NOT NULL,
  qty     INTEGER NOT NULL CHECK (qty > 0),
  PRIMARY KEY (user_id, card_id)
);

-- Seul le hash SHA-256 du jeton est stocké : une fuite de la base ne donne pas de sessions valides.
CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS trades (
  id           TEXT    PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  offered_card TEXT    NOT NULL,
  wanted_card  TEXT    NOT NULL,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS market (
  id                 TEXT    PRIMARY KEY,
  seller_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id            TEXT    NOT NULL,
  type               TEXT    NOT NULL CHECK (type IN ('fixed','auction')),
  starting_price     INTEGER NOT NULL CHECK (starting_price > 0),
  current_price      INTEGER NOT NULL CHECK (current_price > 0),
  highest_bidder_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at         INTEGER NOT NULL,
  end_time           INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_market_end ON market(end_time);

-- Session de quiz : la question en cours (et l'ordre mélangé des options) reste côté serveur.
CREATE TABLE IF NOT EXISTS quiz_sessions (
  user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  started_at    INTEGER NOT NULL,
  answered      INTEGER NOT NULL DEFAULT 0,
  asked         TEXT    NOT NULL DEFAULT '[]',
  pending_id    TEXT,
  pending_order TEXT,
  pending_at    INTEGER
);
`);

/** Exécute `fn` dans une transaction IMMEDIATE : tout réussit ou rien n'est écrit. */
export const atomic = fn => db.transaction(fn).immediate();
