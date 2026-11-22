import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MigrationChangedError,
  MissingDownError,
  migrateDown,
  migrateStatus,
  runMigrations,
} from '../src/migrate.js';
import { FakePool } from './helpers/fake-pool.js';

let dir: string;
let pool: FakePool;

async function write(file: string, sql: string, down?: string) {
  await writeFile(join(dir, file), sql);
  if (down !== undefined) {
    await writeFile(join(dir, 'down', file.replace('.sql', '.down.sql')), down);
  }
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'migrations-'));
  await mkdir(join(dir, 'down'));
  pool = new FakePool();
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('runMigrations', () => {
  it('applies files in name order and records a SHA-256 for each', async () => {
    await write('0002_b.sql', 'CREATE TABLE b (id INT);');
    await write('0001_a.sql', '-- a comment; with a semicolon\nCREATE TABLE a (id INT);\nCREATE INDEX i ON a (id);');
    const applied = await runMigrations(pool.asPool(), dir);
    expect(applied).toEqual(['0001_a.sql', '0002_b.sql']);
    expect(pool.executed).toEqual(['CREATE TABLE a (id INT)', 'CREATE INDEX i ON a (id)', 'CREATE TABLE b (id INT)']);
    expect(pool.ledger.get('0001_a.sql')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('skips applied files on a second run', async () => {
    await write('0001_a.sql', 'CREATE TABLE a (id INT);');
    await runMigrations(pool.asPool(), dir);
    pool.executed = [];
    expect(await runMigrations(pool.asPool(), dir)).toEqual([]);
    expect(pool.executed).toEqual([]);
  });

  it('ignores files that are not .sql', async () => {
    await write('notes.txt', 'hello');
    expect(await runMigrations(pool.asPool(), dir)).toEqual([]);
  });

  it('refuses to run when an applied file changed', async () => {
    await write('0001_a.sql', 'CREATE TABLE a (id INT);');
    await runMigrations(pool.asPool(), dir);
    await write('0001_a.sql', 'CREATE TABLE a (id BIGINT);');
    await write('0002_b.sql', 'CREATE TABLE b (id INT);');
    await expect(runMigrations(pool.asPool(), dir)).rejects.toBeInstanceOf(MigrationChangedError);
    expect(pool.ledger.has('0002_b.sql')).toBe(false);
  });
});

describe('migrateDown', () => {
  beforeEach(async () => {
    await write('0001_a.sql', 'CREATE TABLE a (id INT);', 'DROP TABLE a;');
    await write('0002_b.sql', 'CREATE TABLE b (id INT);', 'DROP TABLE b;');
    await runMigrations(pool.asPool(), dir);
    pool.executed = [];
  });

  it('reverts the newest n migrations, newest first', async () => {
    expect(await migrateDown(pool.asPool(), 2, dir)).toEqual(['0002_b.sql', '0001_a.sql']);
    expect(pool.executed).toEqual(['DROP TABLE b', 'DROP TABLE a']);
    expect(pool.ledger.size).toBe(0);
  });

  it('reverts only one when asked for one', async () => {
    expect(await migrateDown(pool.asPool(), 1, dir)).toEqual(['0002_b.sql']);
    expect([...pool.ledger.keys()]).toEqual(['0001_a.sql']);
  });

  it('changes nothing when a down script is missing', async () => {
    await rm(join(dir, 'down', '0001_a.down.sql'));
    await expect(migrateDown(pool.asPool(), 2, dir)).rejects.toBeInstanceOf(MissingDownError);
    expect(pool.executed).toEqual([]);
    expect(pool.ledger.size).toBe(2);
  });

  it('passes on other read errors', async () => {
    await rm(join(dir, 'down', '0002_b.down.sql'));
    await mkdir(join(dir, 'down', '0002_b.down.sql'));
    await expect(migrateDown(pool.asPool(), 1, dir)).rejects.toThrow(/EISDIR/);
  });

  it('reverts nothing when nothing is applied', async () => {
    await migrateDown(pool.asPool(), 2, dir);
    expect(await migrateDown(pool.asPool(), 1, dir)).toEqual([]);
  });
});

describe('migrateStatus', () => {
  it('reports applied, changed and pending', async () => {
    await write('0001_a.sql', 'CREATE TABLE a (id INT);');
    await write('0002_b.sql', 'CREATE TABLE b (id INT);');
    await runMigrations(pool.asPool(), dir);
    await write('0002_b.sql', 'CREATE TABLE b (id BIGINT);');
    await write('0003_c.sql', 'CREATE TABLE c (id INT);');
    expect(await migrateStatus(pool.asPool(), dir)).toEqual([
      { name: '0001_a.sql', state: 'applied' },
      { name: '0002_b.sql', state: 'changed' },
      { name: '0003_c.sql', state: 'pending' },
    ]);
  });
});
