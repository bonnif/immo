import type { DatabaseSync } from 'node:sqlite';
import type { CollectionLog, SourceReport } from '../../application/ports.ts';

interface ReportRow {
  source: string;
  finished_at: number;
  listing_count: number;
  error: string | null;
  last_success_at: number | null;
}

/** Keeps the latest report of each source. */
export class SqliteCollectionLog implements CollectionLog {
  readonly #database: DatabaseSync;

  constructor(database: DatabaseSync) {
    this.#database = database;
  }

  record({ source, finishedAt, listingCount, error }: SourceReport): void {
    const finishedAtMs = finishedAt.getTime();
    this.#database.prepare(`
      INSERT INTO reports (source, finished_at, listing_count, error, last_success_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (source) DO UPDATE SET
        finished_at = excluded.finished_at, listing_count = excluded.listing_count, error = excluded.error,
        last_success_at = COALESCE(excluded.last_success_at, last_success_at)
    `).run(source, finishedAtMs, listingCount, error, error === null ? finishedAtMs : null);
  }

  latestReports(): SourceReport[] {
    const rows = this.#database.prepare('SELECT * FROM reports ORDER BY source').all() as unknown as ReportRow[];
    return rows.map((row) => ({
      source: row.source,
      finishedAt: new Date(row.finished_at),
      listingCount: row.listing_count,
      error: row.error,
    }));
  }

  lastSuccessOf(source: string): Date | null {
    const row = this.#database.prepare('SELECT last_success_at FROM reports WHERE source = ?')
      .get(source) as Pick<ReportRow, 'last_success_at'> | undefined;
    return row?.last_success_at ? new Date(row.last_success_at) : null;
  }
}
