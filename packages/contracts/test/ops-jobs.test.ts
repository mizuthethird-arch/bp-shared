import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Operation = {
  'x-access': string;
  'x-skeleton'?: boolean;
  requestBody?: unknown;
  responses: Record<string, unknown>;
};
type Spec = { paths: Record<string, Record<string, Operation>>; components: { schemas: Record<string, unknown> } };

const spec = loadYaml('openapi/ops.yaml') as unknown as Spec;
const operation = spec.paths['/internal/jobs/close-business-day']?.post;

describe('T036 close-business-day route', () => {
  it('is specified for services only, with an optional business date', () => {
    expect(operation?.['x-access']).toBe('sys');
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(operation?.requestBody).toBeDefined();
  });

  it('answers the job run, 403 for a staff cookie and 409 while another runner holds the job', () => {
    for (const status of ['200', '401', '403', '409']) {
      expect(operation?.responses[status]).toBeDefined();
    }
    expect(spec.components.schemas['JobRun']).toBeDefined();
    expect(spec.components.schemas['CloseBusinessDayRequest']).toBeDefined();
  });
});
