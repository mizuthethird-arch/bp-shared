import { createPool as createMysqlPool, type Pool, type PoolConnection } from 'mysql2/promise';

export type DbPool = Pool;

export interface DbSettings {
  DB_HOST: string;
  DB_PORT: number;
  DB_USER: string;
  DB_PASSWORD: string;
  DB_NAME: string;
  DB_CONNECTION_LIMIT: number;
}

/** Creates the service's MySQL pool from the common DB_* settings that loadConfig returns. */
export function createPool(settings: DbSettings): DbPool {
  return createMysqlPool({
    host: settings.DB_HOST,
    port: settings.DB_PORT,
    user: settings.DB_USER,
    password: settings.DB_PASSWORD,
    database: settings.DB_NAME,
    connectionLimit: settings.DB_CONNECTION_LIMIT,
    waitForConnections: true,
    connectTimeout: 5000,
  });
}

/** True when the database answers SELECT 1. Used for /readyz. */
export async function pingDb(pool: DbPool): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

/**
 * Runs work inside one transaction on a single connection. Commits when the work resolves,
 * rolls back and rethrows when it rejects, and always releases the connection.
 */
export async function withTransaction<T>(
  pool: DbPool,
  work: (conn: PoolConnection) => Promise<T>,
): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}
