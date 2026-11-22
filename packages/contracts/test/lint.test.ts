import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { contractsDir } from './specs.js';

const lint = (ruleset: string, file: string) =>
  spawnSync('pnpm', ['exec', 'spectral', 'lint', '-r', ruleset, file, '--fail-severity=error'], {
    cwd: contractsDir,
    encoding: 'utf8',
  });

describe('spectral lint', () => {
  it('passes for every openapi file', () => {
    const result = lint('.spectral-openapi.yaml', 'openapi/*.yaml');
    expect(result.status).toBe(0);
  });

  it('passes for asyncapi.yaml', () => {
    const result = lint('.spectral-asyncapi.yaml', 'asyncapi.yaml');
    expect(result.status).toBe(0);
  });

  it('fails for a broken spec', () => {
    const result = lint('.spectral-openapi.yaml', 'test/fixtures/broken-openapi.yaml');
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain('error');
  });
});
