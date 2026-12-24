import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = {
  $ref?: string;
  type?: string | string[];
  format?: string;
  pattern?: string;
  enum?: (string | null)[];
  required?: string[];
  additionalProperties?: boolean;
  items?: Schema;
  properties?: Record<string, Schema>;
};
type Content = { required?: boolean; content?: Record<string, { schema?: Schema }> };
type Operation = {
  operationId?: string;
  'x-access': string;
  'x-skeleton'?: boolean;
  requestBody?: Content;
  responses: Record<string, Content>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const ops = loadYaml('openapi/ops.yaml') as unknown as Spec;
const schemas = ops.components.schemas;
const list = ops.paths['/jobs']?.['get'];
const close = ops.paths['/jobs/close-business-day']?.['post'];
const report = ops.paths['/internal/job-runs']?.['post'];

const REPORTED = ['forecast', 'weather-sync', 'cost-refresh', 'cleanup-unconfirmed-photos'];

const refOf = (content?: Content) => content?.content?.['application/json']?.schema?.$ref;
const expectFields = (schema: Schema | undefined, fields: string[]) => {
  expect(Object.keys(schema?.properties ?? {}).sort()).toEqual([...fields].sort());
  expect([...(schema?.required ?? [])].sort()).toEqual([...fields].sort());
};

describe('scheduled jobs', () => {
  it('moves ops one minor version up', () => {
    expect(ops.info.version).toBe('0.6.0');
  });

  it.each([
    ['the list', list, 'getJobs', 'admin:settings.manage', ['200', '401', '403']],
    ['the close', close, 'postJobsCloseBusinessDay', 'admin:settings.manage', ['200', '401', '403', '409']],
    ['the report', report, 'postInternalJobRuns', 'sys', ['204', '400', '401', '403']],
  ])('%s is specified, with its access and its answers', (_name, operation, operationId, access, codes) => {
    expect(operation?.operationId).toBe(operationId);
    expect(operation?.['x-access']).toBe(access);
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {}).sort()).toEqual(codes);
  });
});

describe('GET /jobs', () => {
  it('gives the list of jobs', () => {
    expect(refOf(list?.responses['200'])).toBe('#/components/schemas/JobList');
    expectFields(schemas['JobList'], ['items']);
    expect(schemas['JobList']?.properties?.['items']).toMatchObject({
      type: 'array',
      items: { $ref: '#/components/schemas/ScheduledJob' },
    });
  });

  it('has the name, the time and the last run of each job, and nothing else', () => {
    const job = schemas['ScheduledJob'];
    expectFields(job, ['name', 'runs_at', 'status', 'last_run_at']);
    expect(job?.additionalProperties).toBe(false);
    expect(job?.properties?.['name']?.$ref).toBe('#/components/schemas/JobName');
    expect(job?.properties?.['last_run_at']?.type).toEqual(['string', 'null']);
    expect(job?.properties?.['last_run_at']?.format).toBe('date-time');
  });

  it('names the five jobs', () => {
    expect([...(schemas['JobName']?.enum ?? [])].sort()).toEqual(['close-business-day', ...REPORTED].sort());
  });

  it('has no status for a job that never ran', () => {
    const status = schemas['ScheduledJob']?.properties?.['status'];
    expect(status?.type).toEqual(['string', 'null']);
    expect(status?.enum).toHaveLength(4);
    expect(status?.enum).toEqual(expect.arrayContaining(['running', 'done', 'failed', null]));
  });

  it.each([
    ['06:00', true],
    ['23:59', true],
    ['24:00', false],
    ['6:00', false],
    ['06:60', false],
    ['06:00:00', false],
  ])('takes %s as the time of a job: %s', (time, isValid) => {
    const pattern = schemas['ScheduledJob']?.properties?.['runs_at']?.pattern;
    expect(pattern).toBeDefined();
    expect(new RegExp(String(pattern)).test(time)).toBe(isValid);
  });

  it.each(['JobList', 'ScheduledJob', 'JobName'])('never carries an error in %s', (name) => {
    expect(schemas[name]).toBeDefined();
    expect(Object.keys(schemas[name]?.properties ?? {}).filter((field) => field.includes('error'))).toEqual([]);
  });
});

describe('POST /jobs/close-business-day', () => {
  it('takes no body and gives the run', () => {
    expect(close).toBeDefined();
    expect(close?.requestBody).toBeUndefined();
    expect(refOf(close?.responses['200'])).toBe('#/components/schemas/JobRun');
    expect(refOf(close?.responses['409'])).toBe('#/components/schemas/Error');
  });
});

describe('POST /internal/job-runs', () => {
  it('needs a report and answers without a body', () => {
    expect(report?.requestBody?.required).toBe(true);
    expect(refOf(report?.requestBody)).toBe('#/components/schemas/JobRunReport');
    expect(report?.responses['204']).toBeDefined();
    expect(report?.responses['204']?.content).toBeUndefined();
    expect(refOf(report?.responses['400'])).toBe('#/components/schemas/Error');
  });

  it('takes the job, how it went and its times, and nothing else', () => {
    const body = schemas['JobRunReport'];
    expectFields(body, ['name', 'status', 'started_at', 'finished_at']);
    expect(body?.additionalProperties).toBe(false);
    expect(body?.properties?.['status']?.enum).toEqual(['done', 'failed']);
    expect(body?.properties?.['started_at']?.format).toBe('date-time');
    expect(body?.properties?.['finished_at']?.format).toBe('date-time');
  });

  it('takes every job but the close of the day, which ops records itself', () => {
    expect([...(schemas['JobRunReport']?.properties?.['name']?.enum ?? [])].sort()).toEqual([...REPORTED].sort());
  });
});
