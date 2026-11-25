import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runCli } from '../src/migrate-command.js';
import { FakePool } from './helpers/fake-pool.js';

let dir: string;
let pool: FakePool;
let out: string[];
let err: string[];

const run = (...argv: string[]) =>
  runCli(argv, { pool: pool.asPool(), dir, out: (line) => out.push(line), err: (line) => err.push(line) });

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'migrations-'));
  await mkdir(join(dir, 'down'));
  await writeFile(join(dir, '0001_a.sql'), 'CREATE TABLE a (id INT);');
  await writeFile(join(dir, 'down', '0001_a.down.sql'), 'DROP TABLE a;');
  pool = new FakePool();
  out = [];
  err = [];
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('bp-migrate commands', () => {
  it('up applies and then reports nothing to apply', async () => {
    expect(await run('up')).toBe(0);
    expect(out).toEqual(['applied: 0001_a.sql']);
    expect(await run('up')).toBe(0);
    expect(out[1]).toBe('nothing to apply');
  });

  it('status lists each file with its state', async () => {
    expect(await run('status')).toBe(0);
    expect(out).toEqual(['pending  0001_a.sql']);
  });

  it('down <n> reverts and reports nothing to revert on an empty ledger', async () => {
    await run('up');
    expect(await run('down', '1')).toBe(0);
    expect(out.at(-1)).toBe('reverted: 0001_a.sql');
    expect(await run('down', '1')).toBe(0);
    expect(out.at(-1)).toBe('nothing to revert');
  });

  it('answers 1 when a down script is missing', async () => {
    await run('up');
    await rm(join(dir, 'down', '0001_a.down.sql'));
    expect(await run('down', '1')).toBe(1);
    expect(err[0]).toContain('no down script');
  });

  it('answers 1 when an applied file changed', async () => {
    await run('up');
    await writeFile(join(dir, '0001_a.sql'), 'CREATE TABLE a (id BIGINT);');
    expect(await run('up')).toBe(1);
    expect(err[0]).toContain('has changed');
  });

  it.each([[[]], [['nope']], [['down']], [['down', '0']], [['down', 'x']], [['down', '1', '2']], [['up', 'extra']], [['status', 'x']]])(
    'answers 2 with usage for %j',
    async (argv) => {
      expect(await run(...argv)).toBe(2);
      expect(err[0]).toContain('usage:');
    },
  );

  it('rethrows unexpected errors', async () => {
    await rm(dir, { recursive: true, force: true });
    await expect(run('up')).rejects.toThrow(/ENOENT/);
  });
});
