import pg from 'pg';
import type { Database } from './database.ts';

export interface ClosableDatabase extends Database {
  close(): Promise<void>;
}

export function connectToPostgres(connectionString: string): ClosableDatabase {
  const pool = new pg.Pool({ connectionString, max: 5, idleTimeoutMillis: 5_000 });
  // Without a listener, a connection dropped while idle would crash the process.
  pool.on('error', (error) => console.warn(`Connexion Postgres perdue : ${error.message}`));
  return {
    query: async <Row>(sql: string, parameters?: unknown[]) => ({ rows: (await pool.query(sql, parameters)).rows as Row[] }),
    close: () => pool.end(),
  };
}
