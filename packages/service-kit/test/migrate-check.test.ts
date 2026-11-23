import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runCheck } from '../src/migrate-check.js';

let dir: string;
let out: string[];
let err: string[];

const check = () => runCheck(dir, (line) => out.push(line), (line) => err.push(line));

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'migrate-check-'));
  out = [];
  err = [];
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('bp-migrate check', () => {
  it('passes when every migration has a down file', async () => {
    await mkdir(join(dir, 'down'));
    await writeFile(join(dir, '0001_a.sql'), 'CREATE TABLE a (id INT);');
    await writeFile(join(dir, 'down', '0001_a.down.sql'), 'DROP TABLE a;');
    expect(await check()).toBe(0);
    expect(out).toEqual(['every migration has a down script']);
  });

  it('fails and names each migration without a down file', async () => {
    await mkdir(join(dir, 'down'));
    await writeFile(join(dir, '0001_a.sql'), 'CREATE TABLE a (id INT);');
    await writeFile(join(dir, '0002_b.sql'), 'CREATE TABLE b (id INT);');
    await writeFile(join(dir, 'down', '0001_a.down.sql'), 'DROP TABLE a;');
    expect(await check()).toBe(1);
    expect(err).toEqual(['no down script for 0002_b.sql']);
  });

  it('fails when the down folder does not exist', async () => {
    await writeFile(join(dir, '0001_a.sql'), 'CREATE TABLE a (id INT);');
    expect(await check()).toBe(1);
    expect(err).toEqual(['no down script for 0001_a.sql']);
  });

  it('fails when a down file has no matching migration', async () => {
    await mkdir(join(dir, 'down'));
    await writeFile(join(dir, 'down', '0009_old.down.sql'), 'SELECT 1;');
    expect(await check()).toBe(1);
    expect(err).toEqual(['down script 0009_old.down.sql has no migration']);
  });

  it('passes for an empty folder', async () => {
    expect(await check()).toBe(0);
  });
  it('rethrows an error that is not a missing folder', async () => {
    await writeFile(join(dir, 'file.txt'), 'x');
    await expect(runCheck(join(dir, 'file.txt'), () => {}, () => {})).rejects.toThrow();
  });
});
