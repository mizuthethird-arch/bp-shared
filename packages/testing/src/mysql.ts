import { randomBytes } from 'node:crypto';
import { MySqlContainer } from '@testcontainers/mysql';
import { createPool, runMigrations, type DbPool } from '@barpraza/service-kit';

export const MYSQL_IMAGE = 'mysql:8.4';

export interface TestDatabase {
  name: string;
  pool: DbPool;
  drop(): Promise<void>;
}

export interface MysqlHandle {
  createDatabase(options?: { migrationsDir?: string }): Promise<TestDatabase>;
  stop(): Promise<void>;
}

interface Connection {
  host: string;
  port: number;
  password: string;
}

function settings(connection: Connection, database: string) {
  return {
    DB_HOST: connection.host,
    DB_PORT: connection.port,
    DB_USER: 'root',
    DB_PASSWORD: connection.password,
    DB_NAME: database,
    DB_CONNECTION_LIMIT: 4,
  };
}

/** Wraps a MySQL connection: createDatabase() makes a database per call, stop() ends the pools and the container. */
function mysqlHandle(connection: Connection, stopContainer: () => Promise<void>): MysqlHandle {
  const admin = createPool(settings(connection, 'mysql'));
  return {
    async createDatabase(options = {}) {
      const name = `test_${randomBytes(6).toString('hex')}`;
      await admin.query(`CREATE DATABASE \`${name}\``);
      const pool = createPool(settings(connection, name));
      if (options.migrationsDir !== undefined) await runMigrations(pool, options.migrationsDir);
      return {
        name,
        pool,
        async drop() {
          await pool.end();
          await admin.query(`DROP DATABASE IF EXISTS \`${name}\``);
        },
      };
    },
    async stop() {
      await admin.end();
      await stopContainer();
    },
  };
}

/**
 * Starts MySQL 8.4 in a container, or reuses the one the global setup started (BP_TEST_MYSQL_*).
 * Each createDatabase() call makes a new database, so every test file works on its own data.
 */
export async function startMysql(): Promise<MysqlHandle> {
  const host = process.env['BP_TEST_MYSQL_HOST'];
  if (host !== undefined) {
    const port = Number(process.env['BP_TEST_MYSQL_PORT']);
    const password = String(process.env['BP_TEST_MYSQL_ROOT_PASSWORD']);
    return mysqlHandle({ host, port, password }, () => Promise.resolve());
  }
  const container = await new MySqlContainer(MYSQL_IMAGE).start();
  const connection = { host: container.getHost(), port: container.getPort(), password: container.getRootPassword() };
  return mysqlHandle(connection, async () => {
    await container.stop();
  });
}
