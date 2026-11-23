import { migrateDown, runMigrations, type DbPool } from '@barpraza/service-kit';
import type { RowDataPacket } from 'mysql2';
import { startMysql } from './mysql.js';

const LEDGER = 'schema_migrations';

async function tableNames(pool: DbPool): Promise<string[]> {
  const [rows] = await pool.query<RowDataPacket[]>('SHOW TABLES');
  return rows.map((row) => String(Object.values(row)[0])).filter((name) => name !== LEDGER).sort();
}

async function dumpSchema(pool: DbPool): Promise<string[]> {
  const dumps: string[] = [];
  for (const name of await tableNames(pool)) {
    const [rows] = await pool.query<RowDataPacket[]>(`SHOW CREATE TABLE \`${name}\``);
    dumps.push(String(rows[0]?.['Create Table'] ?? rows[0]?.['Create View']));
  }
  return dumps;
}

/**
 * Runs the migrations in dir on a fresh MySQL database: up, dump SHOW CREATE TABLE, down to nothing,
 * up again and compare. Throws when a down script leaves a table behind or the second schema differs.
 */
export async function migrationRoundTrip(dir: string): Promise<void> {
  const mysql = await startMysql();
  const db = await mysql.createDatabase();
  try {
    const applied = await runMigrations(db.pool, dir);
    const first = await dumpSchema(db.pool);
    await migrateDown(db.pool, applied.length, dir);
    const left = await tableNames(db.pool);
    if (left.length > 0) throw new Error(`tables left after down: ${left.join(', ')}`);
    await runMigrations(db.pool, dir);
    if (JSON.stringify(await dumpSchema(db.pool)) !== JSON.stringify(first)) {
      throw new Error('schema differs after up, down and up');
    }
  } finally {
    await db.drop();
    await mysql.stop();
  }
}
