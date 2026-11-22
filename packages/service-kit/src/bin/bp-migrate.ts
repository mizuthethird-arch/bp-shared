#!/usr/bin/env node
import { resolve } from 'node:path';
import { loadConfig } from '../config.js';
import { createPool } from '../db.js';
import { runCli } from '../migrate-command.js';

const config = loadConfig();
const pool = createPool(config);
try {
  process.exitCode = await runCli(process.argv.slice(2), {
    pool,
    dir: resolve(process.env['MIGRATIONS_DIR'] ?? 'migrations'),
    out: (line) => process.stdout.write(`${line}\n`),
    err: (line) => process.stderr.write(`${line}\n`),
  });
} finally {
  await pool.end();
}
