import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS listings (
    id INTEGER PRIMARY KEY,
    url TEXT NOT NULL UNIQUE,
    source TEXT NOT NULL,
    content TEXT NOT NULL,
    first_seen_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    is_favorite INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE TABLE IF NOT EXISTS prices (
    listing_id INTEGER NOT NULL REFERENCES listings(id),
    price REAL NOT NULL,
    observed_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS prices_by_listing ON prices(listing_id, observed_at);
  CREATE TABLE IF NOT EXISTS extractions (
    url TEXT PRIMARY KEY,
    fingerprint TEXT NOT NULL,
    facts TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS reports (
    source TEXT PRIMARY KEY,
    finished_at INTEGER NOT NULL,
    listing_count INTEGER NOT NULL,
    error TEXT,
    last_success_at INTEGER
  ) STRICT;
`;

export function openDatabase(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const database = new DatabaseSync(path);
  database.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  database.exec(SCHEMA);
  return database;
}
