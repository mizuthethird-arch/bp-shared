import type { DbPool } from './db.js';
import {
  MigrationChangedError,
  MissingDownError,
  migrateDown,
  migrateStatus,
  runMigrations,
} from './migrate.js';

export interface CommandDeps {
  pool: DbPool;
  dir: string;
  out: (line: string) => void;
  err: (line: string) => void;
}

const USAGE = 'usage: bp-migrate up | bp-migrate down <n> | bp-migrate status | bp-migrate check';

/**
 * Runs `up`, `down <n>` or `status`. Exit codes: 0 done, 1 refused by the runner
 * (changed file or missing down script), 2 bad arguments.
 */
export async function runCli(argv: readonly string[], deps: CommandDeps): Promise<number> {
  const [command, count] = argv;
  try {
    if (command === 'up' && argv.length === 1) {
      const applied = await runMigrations(deps.pool, deps.dir);
      deps.out(applied.length === 0 ? 'nothing to apply' : `applied: ${applied.join(', ')}`);
      return 0;
    }
    if (command === 'down' && argv.length === 2 && count !== undefined && /^[1-9]\d*$/.test(count)) {
      const reverted = await migrateDown(deps.pool, Number(count), deps.dir);
      deps.out(reverted.length === 0 ? 'nothing to revert' : `reverted: ${reverted.join(', ')}`);
      return 0;
    }
    if (command === 'status' && argv.length === 1) {
      for (const status of await migrateStatus(deps.pool, deps.dir)) {
        deps.out(`${status.state.padEnd(9)}${status.name}`);
      }
      return 0;
    }
  } catch (error) {
    if (error instanceof MigrationChangedError || error instanceof MissingDownError) {
      deps.err(error.message);
      return 1;
    }
    throw error;
  }
  deps.err(USAGE);
  return 2;
}
