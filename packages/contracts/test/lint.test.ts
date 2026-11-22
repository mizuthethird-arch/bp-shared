import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contractsDir } from './specs.js';

const lint = (...files: string[]) =>
  spawnSync('pnpm', ['exec', 'spectral', 'lint', ...files, '--fail-severity=error'], {
    cwd: contractsDir,
    encoding: 'utf8',
  });

describe('spectral lint', () => {
  it('passes for every openapi file and asyncapi.yaml', () => {
    const result = lint('openapi/*.yaml', 'asyncapi.yaml');
    expect(result.stdout + result.stderr).not.toMatch(/error/i);
    expect(result.status).toBe(0);
  });

  it('fails for a broken spec', () => {
    const result = lint(join('test', 'fixtures', 'broken-openapi.yaml'));
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain('error');
  });
});
