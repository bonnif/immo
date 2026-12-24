import { PGlite } from '@electric-sql/pglite';
import type { Database } from '../../src/infrastructure/persistence/database.ts';
import { createSchema } from '../../src/infrastructure/persistence/schema.ts';

const TABLES = 'listings, prices, extractions, readings, reports, collection_lock, login_failures';

let shared: Promise<PGlite> | undefined;

/** A real Postgres embedded in the test process, emptied before each use. */
export async function emptyDatabase(): Promise<Database> {
  shared ??= (async () => {
    const database = new PGlite();
    await createSchema(database);
    return database;
  })();
  const database = await shared;
  await database.query(`TRUNCATE ${TABLES} RESTART IDENTITY`);
  return database;
}
