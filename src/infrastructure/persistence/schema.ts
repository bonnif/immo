import type { Database } from './database.ts';

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS listings (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    url TEXT NOT NULL UNIQUE,
    source TEXT NOT NULL,
    content JSONB NOT NULL,
    first_seen_at TIMESTAMPTZ NOT NULL,
    last_seen_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_favorite BOOLEAN NOT NULL DEFAULT FALSE
  )`,
  `CREATE TABLE IF NOT EXISTS prices (
    listing_id INTEGER NOT NULL REFERENCES listings(id),
    price DOUBLE PRECISION NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS prices_by_listing ON prices (listing_id, observed_at)',
  `CREATE TABLE IF NOT EXISTS extractions (
    url TEXT PRIMARY KEY,
    fingerprint TEXT NOT NULL,
    facts JSONB NOT NULL
  )`,
  'CREATE TABLE IF NOT EXISTS readings (url TEXT PRIMARY KEY, read_at TIMESTAMPTZ NOT NULL)',
  `CREATE TABLE IF NOT EXISTS reports (
    source TEXT PRIMARY KEY,
    finished_at TIMESTAMPTZ NOT NULL,
    listing_count INTEGER NOT NULL,
    error TEXT,
    last_success_at TIMESTAMPTZ
  )`,
  'CREATE TABLE IF NOT EXISTS collection_lock (id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id), held_since TIMESTAMPTZ NOT NULL)',
  'CREATE TABLE IF NOT EXISTS login_failures (address TEXT NOT NULL, failed_at TIMESTAMPTZ NOT NULL)',
];

/** Safe to run repeatedly: only creates what is missing. */
export async function createSchema(database: Database): Promise<void> {
  for (const statement of STATEMENTS) await database.query(statement);
}
