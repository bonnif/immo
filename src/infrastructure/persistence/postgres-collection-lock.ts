import type { CollectionLock } from '../../application/ports.ts';
import type { Database } from './database.ts';

/** Expires by itself, in case a server is stopped before it can release the lock. */
export class PostgresCollectionLock implements CollectionLock {
  readonly #database: Database;
  readonly #lifetimeMs: number;

  constructor(database: Database, lifetimeMs: number) {
    this.#database = database;
    this.#lifetimeMs = lifetimeMs;
  }

  async tryAcquire(now: Date): Promise<boolean> {
    const { rows } = await this.#database.query(`
      INSERT INTO collection_lock (held_since) VALUES ($1)
      ON CONFLICT (id) DO UPDATE SET held_since = excluded.held_since WHERE collection_lock.held_since <= $2
      RETURNING id
    `, [now, this.#expiryLimit(now)]);
    return rows.length === 1;
  }

  async release(): Promise<void> {
    await this.#database.query('DELETE FROM collection_lock');
  }

  async isHeld(now: Date): Promise<boolean> {
    const { rows } = await this.#database.query('SELECT id FROM collection_lock WHERE held_since > $1', [this.#expiryLimit(now)]);
    return rows.length === 1;
  }

  #expiryLimit(now: Date): Date {
    return new Date(now.getTime() - this.#lifetimeMs);
  }
}
