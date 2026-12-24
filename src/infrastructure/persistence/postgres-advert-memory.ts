import type { ExtractionCache, ReadingHistory } from '../../application/ports.ts';
import type { PropertyFacts } from '../../domain/listing.ts';
import type { Database } from './database.ts';

/** Remembers when each advert was read and what was found in it. */
export class PostgresAdvertMemory implements ExtractionCache, ReadingHistory {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async find(url: string, fingerprint: string): Promise<PropertyFacts | null> {
    const { rows } = await this.#database.query<{ facts: PropertyFacts }>(
      'SELECT facts FROM extractions WHERE url = $1 AND fingerprint = $2', [url, fingerprint],
    );
    return rows[0]?.facts ?? null;
  }

  async store(url: string, fingerprint: string, facts: PropertyFacts): Promise<void> {
    await this.#database.query(`
      INSERT INTO extractions (url, fingerprint, facts) VALUES ($1, $2, $3)
      ON CONFLICT (url) DO UPDATE SET fingerprint = excluded.fingerprint, facts = excluded.facts
    `, [url, fingerprint, JSON.stringify(facts)]);
  }

  async sortByUrgency(urls: readonly string[]): Promise<string[]> {
    const { rows } = await this.#database.query<{ url: string }>(`
      SELECT requested.url FROM unnest($1::text[]) WITH ORDINALITY AS requested (url, position)
      LEFT JOIN readings USING (url)
      ORDER BY read_at NULLS FIRST, position
    `, [urls]);
    return rows.map(({ url }) => url);
  }

  async markRead(url: string, readAt: Date): Promise<void> {
    await this.#database.query(`
      INSERT INTO readings (url, read_at) VALUES ($1, $2)
      ON CONFLICT (url) DO UPDATE SET read_at = excluded.read_at
    `, [url, readAt]);
  }
}
