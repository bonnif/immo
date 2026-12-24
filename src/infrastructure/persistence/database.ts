/** The little we need from a Postgres client, so that tests can run on an embedded one. */
export interface Database {
  query<Row>(sql: string, parameters?: unknown[]): Promise<{ rows: Row[] }>;
}
