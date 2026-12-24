import type { DatabaseSync } from 'node:sqlite';
import type { ExtractionCache } from '../../application/ports.ts';
import type { PropertyFacts } from '../../domain/listing.ts';

export class SqliteExtractionCache implements ExtractionCache {
  readonly #database: DatabaseSync;

  constructor(database: DatabaseSync) {
    this.#database = database;
  }

  find(url: string, fingerprint: string): PropertyFacts | null {
    const row = this.#database.prepare('SELECT facts FROM extractions WHERE url = ? AND fingerprint = ?')
      .get(url, fingerprint) as { facts: string } | undefined;
    return row ? JSON.parse(row.facts) as PropertyFacts : null;
  }

  store(url: string, fingerprint: string, facts: PropertyFacts): void {
    this.#database.prepare('INSERT OR REPLACE INTO extractions (url, fingerprint, facts) VALUES (?, ?, ?)')
      .run(url, fingerprint, JSON.stringify(facts));
  }
}
