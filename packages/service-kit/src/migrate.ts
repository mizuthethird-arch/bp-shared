import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RowDataPacket } from 'mysql2';
import type { DbPool } from './db.js';

interface LedgerRow extends RowDataPacket {
  name: string;
  checksum: string;
}

export interface MigrationStatus {
  name: string;
  state: 'applied' | 'pending' | 'changed';
}

/** An applied migration file no longer matches the checksum recorded when it ran. */
export class MigrationChangedError extends Error {
  constructor(readonly file: string) {
    super(`applied migration ${file} has changed since it ran; restore the file or add a new migration`);
    this.name = 'MigrationChangedError';
  }
}

/** A migration cannot be reverted because its down script is not in down/. */
export class MissingDownError extends Error {
  constructor(readonly file: string) {
    super(`migration ${file} has no down script in down/`);
    this.name = 'MissingDownError';
  }
}

function checksumOf(raw: Buffer): string {
  return createHash('sha256').update(raw).digest('hex');
}

/** Splits a migration file into statements, ignoring full-line comments. */
function statementsOf(raw: string): string[] {
  const code = raw
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');
  return code
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

async function migrationFiles(dir: string): Promise<string[]> {
  return (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort();
}

async function ensureLedger(pool: DbPool): Promise<void> {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name       VARCHAR(190) NOT NULL,
       applied_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
       checksum   CHAR(64)     NOT NULL,
       PRIMARY KEY (name)
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  );
}

/** The applied files in name order, each with the checksum recorded when it ran. */
async function readLedger(pool: DbPool): Promise<Map<string, string>> {
  const [rows] = await pool.query<LedgerRow[]>('SELECT name, checksum FROM schema_migrations ORDER BY name');
  return new Map(rows.map((row) => [row.name, row.checksum]));
}

/**
 * Applies every *.sql file in dir in name order, once, and records its SHA-256 in schema_migrations.
 * Refuses to run when an applied file no longer matches its recorded checksum.
 * Returns the names applied by this call.
 */
export async function runMigrations(pool: DbPool, dir: string): Promise<string[]> {
  await ensureLedger(pool);
  const applied = await readLedger(pool);
  const newlyApplied: string[] = [];

  for (const file of await migrationFiles(dir)) {
    const raw = await readFile(join(dir, file));
    const checksum = checksumOf(raw);
    const recorded = applied.get(file);

    if (recorded === undefined) {
      for (const statement of statementsOf(raw.toString('utf8'))) {
        await pool.query(statement);
      }
      await pool.query('INSERT INTO schema_migrations (name, checksum) VALUES (?, ?)', [file, checksum]);
      newlyApplied.push(file);
    } else if (recorded !== checksum) {
      throw new MigrationChangedError(file);
    }
  }
  return newlyApplied;
}

async function readDownScript(dir: string, file: string): Promise<string> {
  const downFile = file.replace(/\.sql$/, '.down.sql');
  try {
    return await readFile(join(dir, 'down', downFile), 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new MissingDownError(file);
    }
    throw error;
  }
}

/**
 * Reverts the newest `steps` applied migrations, newest first, with the scripts in down/.
 * Every down script is read before any statement runs, so a missing one changes nothing.
 * Returns the names reverted.
 */
export async function migrateDown(pool: DbPool, steps: number, dir: string): Promise<string[]> {
  await ensureLedger(pool);
  const targets = [...(await readLedger(pool)).keys()].reverse().slice(0, steps);

  const plan: { file: string; statements: string[] }[] = [];
  for (const file of targets) {
    plan.push({ file, statements: statementsOf(await readDownScript(dir, file)) });
  }

  for (const { file, statements } of plan) {
    for (const statement of statements) {
      await pool.query(statement);
    }
    await pool.query('DELETE FROM schema_migrations WHERE name = ?', [file]);
  }
  return targets;
}

/** Each migration file with its state: applied, pending, or changed since it ran. */
export async function migrateStatus(pool: DbPool, dir: string): Promise<MigrationStatus[]> {
  await ensureLedger(pool);
  const applied = await readLedger(pool);
  const statuses: MigrationStatus[] = [];

  for (const file of await migrationFiles(dir)) {
    const recorded = applied.get(file);
    if (recorded === undefined) {
      statuses.push({ name: file, state: 'pending' });
    } else {
      const unchanged = recorded === checksumOf(await readFile(join(dir, file)));
      statuses.push({ name: file, state: unchanged ? 'applied' : 'changed' });
    }
  }
  return statuses;
}
