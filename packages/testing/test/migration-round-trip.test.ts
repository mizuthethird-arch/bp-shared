import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrationRoundTrip } from '../src/index.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'round-trip-'));
  await mkdir(join(dir, 'down'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function migration(name: string, up: string, down: string): Promise<void> {
  await writeFile(join(dir, `${name}.sql`), up);
  await writeFile(join(dir, 'down', `${name}.down.sql`), down);
}

describe('migrationRoundTrip', () => {
  it('passes when down removes what up created and up gives the same schema again', async () => {
    await migration('0001_items', 'CREATE TABLE items (id INT PRIMARY KEY);', 'DROP TABLE items;');
    await migration('0002_name', 'ALTER TABLE items ADD COLUMN name VARCHAR(20);', 'ALTER TABLE items DROP COLUMN name;');
    await expect(migrationRoundTrip(dir)).resolves.toBeUndefined();
  });

  it('fails when a down script leaves a table behind', async () => {
    await migration('0001_items', 'CREATE TABLE items (id INT PRIMARY KEY);', 'SELECT 1;');
    await expect(migrationRoundTrip(dir)).rejects.toThrow('tables left after down: items');
  });

  it('fails when the schema after the second up differs from the first', async () => {
    await migration(
      '0001_random',
      'CREATE TABLE random_ids (id INT AUTO_INCREMENT PRIMARY KEY); INSERT INTO random_ids (id) VALUES (FLOOR(RAND() * 1000000000) + 1);',
      'DROP TABLE random_ids;',
    );
    await expect(migrationRoundTrip(dir)).rejects.toThrow('schema differs after up, down and up');
  });
});
