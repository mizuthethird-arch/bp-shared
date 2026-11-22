import { describe, expect, it } from 'vitest';
import { loadYaml, openapiFiles } from './specs.js';

type Operation = { 'x-access'?: string; responses?: Record<string, unknown> };
type Spec = {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, { properties?: Record<string, unknown> }> };
};

const accessPattern = /^(pub|auth|hook|sys|admin:[a-z]+\.[a-z]+)$/;
const methods = ['get', 'post', 'put', 'patch', 'delete'];

describe.each(openapiFiles())('%s', (file) => {
  const spec = loadYaml(`openapi/${file}`) as unknown as Spec;

  it('has the shared Error, Money and CursorPage components', () => {
    expect(Object.keys(spec.components.schemas)).toEqual(expect.arrayContaining(['Error', 'Money', 'CursorPage']));
  });

  it('names an access for every operation', () => {
    const accesses = Object.values(spec.paths).flatMap((item) =>
      methods.filter((m) => item[m]).map((m) => item[m]?.['x-access']),
    );
    for (const access of accesses) expect(access).toMatch(accessPattern);
  });

  it('declares error codes as lowercase snake_case', () => {
    const error = JSON.stringify(spec.components.schemas.Error);
    expect(error).toContain('^[a-z][a-z0-9_]*$');
  });
});
