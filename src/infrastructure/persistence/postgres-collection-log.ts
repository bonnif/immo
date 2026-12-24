import type { CollectionLog, SourceReport } from '../../application/ports.ts';
import type { Database } from './database.ts';

interface ReportRow {
  source: string;
  finished_at: Date;
  listing_count: number;
  error: string | null;
}

/** Keeps the latest report of each source. */
export class PostgresCollectionLog implements CollectionLog {
  readonly #database: Database;

  constructor(database: Database) {
    this.#database = database;
  }

  async record({ source, finishedAt, listingCount, error }: SourceReport): Promise<void> {
    await this.#database.query(`
      INSERT INTO reports (source, finished_at, listing_count, error, last_success_at) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (source) DO UPDATE SET
        finished_at = excluded.finished_at, listing_count = excluded.listing_count, error = excluded.error,
        last_success_at = COALESCE(excluded.last_success_at, reports.last_success_at)
    `, [source, finishedAt, listingCount, error, error === null ? finishedAt : null]);
  }

  async latestReports(): Promise<SourceReport[]> {
    const { rows } = await this.#database.query<ReportRow>('SELECT source, finished_at, listing_count, error FROM reports ORDER BY source');
    return rows.map((row) => ({
      source: row.source,
      finishedAt: row.finished_at,
      listingCount: row.listing_count,
      error: row.error,
    }));
  }

  async lastSuccessOf(source: string): Promise<Date | null> {
    const { rows } = await this.#database.query<{ last_success_at: Date | null }>(
      'SELECT last_success_at FROM reports WHERE source = $1', [source],
    );
    return rows[0]?.last_success_at ?? null;
  }
}
