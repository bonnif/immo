import type { LoginThrottle } from '../../application/ports.ts';
import type { Database } from './database.ts';

const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1_000;

/** Slows down password guessing: an address is blocked after too many recent failures. */
export class PostgresLoginThrottle implements LoginThrottle {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async isBlocked(address: string, now: Date): Promise<boolean> {
    const { rows } = await this.#database.query<{ failures: number }>(
      'SELECT count(*)::int AS failures FROM login_failures WHERE address = $1 AND failed_at > $2', [address, windowStart(now)],
    );
    return (rows[0]?.failures ?? 0) >= MAX_FAILURES;
  }

  async recordFailure(address: string, now: Date): Promise<void> {
    await this.#database.query('DELETE FROM login_failures WHERE failed_at <= $1', [windowStart(now)]);
    await this.#database.query('INSERT INTO login_failures (address, failed_at) VALUES ($1, $2)', [address, now]);
  }
}

function windowStart(now: Date): Date {
  return new Date(now.getTime() - WINDOW_MS);
}
