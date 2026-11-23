#!/usr/bin/env node
import { resolve } from 'node:path';
import { loadConfig } from '../config.js';
import { createPool } from '../db.js';
import { runCli } from '../migrate-command.js';
import { runCheck } from '../migrate-check.js';

const dir = resolve(process.env['MIGRATIONS_DIR'] ?? 'migrations');
const out = (line: string): void => void process.stdout.write(`${line}\n`);
const err = (line: string): void => void process.stderr.write(`${line}\n`);

if (process.argv[2] === 'check') {
  process.exit(await runCheck(dir, out, err));
}

const config = loadConfig();
const pool = createPool(config);
try {
  process.exitCode = await runCli(process.argv.slice(2), { pool, dir, out, err });
} finally {
  await pool.end();
}
