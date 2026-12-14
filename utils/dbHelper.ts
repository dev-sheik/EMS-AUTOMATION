/**
 * Database helper placeholder.
 * Wire up your driver (pg, mysql2, mssql, oracledb) here and read the
 * connection string from environment variables (DB_URL) - never hardcode it.
 */
export class DbHelper {
  constructor(private readonly connectionString = process.env.DB_URL ?? '') {}

  async query<T = unknown>(): Promise<T[]> {
    if (!this.connectionString) {
      throw new Error('DB_URL is not configured; DbHelper cannot run queries.');
    }
    throw new Error('DbHelper.query not implemented: install a DB driver and implement.');
  }
}
