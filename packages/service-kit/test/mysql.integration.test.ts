import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MySqlContainer, type StartedMySqlContainer } from '@testcontainers/mysql';
import type { RowDataPacket } from 'mysql2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool, pingDb, withTransaction, type DbPool } from '../src/db.js';
import { MigrationChangedError, migrateDown, migrateStatus, runMigrations } from '../src/migrate.js';

let container: StartedMySqlContainer;
let pool: DbPool;
let dir: string;

async function tables(): Promise<string[]> {
  const [rows] = await pool.query<RowDataPacket[]>('SHOW TABLES');
  return rows.map((row) => String(Object.values(row)[0]));
}

beforeAll(async () => {
  container = await new MySqlContainer('mysql:8.4').start();
  pool = createPool({
    DB_HOST: container.getHost(),
    DB_PORT: container.getPort(),
    DB_USER: container.getUsername(),
    DB_PASSWORD: container.getUserPassword(),
    DB_NAME: container.getDatabase(),
    DB_CONNECTION_LIMIT: 4,
  });
  dir = await mkdtemp(join(tmpdir(), 'migrations-'));
  await mkdir(join(dir, 'down'));
  await writeFile(join(dir, '0001_items.sql'), '-- items\nCREATE TABLE items (id INT PRIMARY KEY, name VARCHAR(50) NOT NULL);\n');
  await writeFile(join(dir, 'down', '0001_items.down.sql'), 'DROP TABLE items;\n');
  await writeFile(join(dir, '0002_tags.sql'), 'CREATE TABLE tags (id INT PRIMARY KEY);\nALTER TABLE tags ADD COLUMN label VARCHAR(20);\n');
  await writeFile(join(dir, 'down', '0002_tags.down.sql'), 'DROP TABLE tags;\n');
}, 180_000);

afterAll(async () => {
  await pool.end();
  await container.stop();
  await rm(dir, { recursive: true, force: true });
});

describe('against a real MySQL 8.4', () => {
  it('pings the database', async () => {
    expect(await pingDb(pool)).toBe(true);
  });

  it('runs up, down and up again, and stays idempotent', async () => {
    expect(await runMigrations(pool, dir)).toEqual(['0001_items.sql', '0002_tags.sql']);
    expect(await tables()).toEqual(expect.arrayContaining(['items', 'tags', 'schema_migrations']));
    expect(await runMigrations(pool, dir)).toEqual([]);

    expect(await migrateDown(pool, 2, dir)).toEqual(['0002_tags.sql', '0001_items.sql']);
    expect(await tables()).toEqual(['schema_migrations']);

    expect(await runMigrations(pool, dir)).toEqual(['0001_items.sql', '0002_tags.sql']);
    expect(await migrateStatus(pool, dir)).toEqual([
      { name: '0001_items.sql', state: 'applied' },
      { name: '0002_tags.sql', state: 'applied' },
    ]);
  });

  it('refuses to run when an applied file changed', async () => {
    await writeFile(join(dir, '0001_items.sql'), 'CREATE TABLE items (id BIGINT PRIMARY KEY);\n');
    await expect(runMigrations(pool, dir)).rejects.toBeInstanceOf(MigrationChangedError);
    expect((await migrateStatus(pool, dir))[0]?.state).toBe('changed');
  });

  it('commits a transaction and rolls back a failed one', async () => {
    await withTransaction(pool, (conn) => conn.query('INSERT INTO tags (id, label) VALUES (1, ?)', ['kept']));
    await expect(
      withTransaction(pool, async (conn) => {
        await conn.query('INSERT INTO tags (id, label) VALUES (2, ?)', ['lost']);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    const [rows] = await pool.query<RowDataPacket[]>('SELECT id FROM tags');
    expect(rows.map((row) => row['id'])).toEqual([1]);
  });
});
