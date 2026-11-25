import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

async function sqlFiles(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort();
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return [];
    throw error;
  }
}

/**
 * Checks that every migration in dir has a matching down/<name>.down.sql and the other way round.
 * Prints each problem to err and returns 1 when there is one, 0 when the folder is consistent.
 */
export async function runCheck(
  dir: string,
  out: (line: string) => void,
  err: (line: string) => void,
): Promise<number> {
  const ups = await sqlFiles(dir);
  const downs = await sqlFiles(join(dir, 'down'));
  const missing = ups.filter((up) => !downs.includes(up.replace(/\.sql$/, '.down.sql')));
  const orphans = downs.filter((down) => !ups.includes(down.replace(/\.down\.sql$/, '.sql')));
  for (const up of missing) err(`no down script for ${up}`);
  for (const down of orphans) err(`down script ${down} has no migration`);
  if (missing.length + orphans.length > 0) return 1;
  out('every migration has a down script');
  return 0;
}
