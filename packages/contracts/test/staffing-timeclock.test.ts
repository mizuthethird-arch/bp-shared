import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contractsDir, loadYaml } from './specs.js';

type Schema = {
  $ref?: string;
  type?: string | string[];
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, Schema>;
  items?: Schema;
  oneOf?: Schema[];
  enum?: string[];
  pattern?: string;
  format?: string;
  minLength?: number;
  maxLength?: number;
};
type Content = {
  $ref?: string;
  headers?: Record<string, unknown>;
  content?: Record<string, { schema?: Schema }>;
};
type Parameter = { name?: string; in?: string; required?: boolean; schema?: Schema };
type Operation = {
  operationId?: string;
  'x-access'?: string;
  'x-skeleton'?: boolean;
  parameters?: Parameter[];
  requestBody?: Content & { required?: boolean };
  responses: Record<string, Content>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema>; responses?: Record<string, Content> };
};

const staffing = loadYaml('openapi/staffing.yaml') as unknown as Spec;
const identity = loadYaml('openapi/identity.yaml') as unknown as Spec;
const pkg = JSON.parse(readFileSync(join(contractsDir, 'package.json'), 'utf8')) as { version: string };

const clockIn = staffing.paths['/timeclock/clock-in']?.post;
const clockOut = staffing.paths['/timeclock/clock-out']?.post;
const entries = staffing.paths['/timeclock/entries']?.get;
const correct = staffing.paths['/timeclock/entries/{id}']?.patch;
const staffList = identity.paths['/internal/staff']?.get;
const pinCheck = identity.paths['/internal/staff/{id}/pin-check']?.post;

const lastPart = (ref = '') => ref.split('/').at(-1) ?? '';

/** The schema itself, or the named one when it is a reference. */
const schemaOf = (spec: Spec, schema?: Schema): Schema | undefined =>
  schema?.$ref === undefined ? schema : spec.components.schemas[lastPart(schema.$ref)];

/** The response itself, or the shared one when it is a reference. */
const responseOf = (spec: Spec, operation: Operation | undefined, status: string): Content | undefined => {
  const response = operation?.responses[status];
  return response?.$ref === undefined ? response : spec.components.responses?.[lastPart(response.$ref)];
};

const jsonOf = (content?: Content) => content?.content?.['application/json']?.schema;
const codesOf = (operation?: Operation) => Object.keys(operation?.responses ?? {}).sort();
const parameterOf = (operation: Operation | undefined, name: string) =>
  operation?.parameters?.find((parameter) => parameter.name === name);
const fieldsOf = (schema?: Schema) => Object.keys(schema?.properties ?? {}).sort();
const sorted = (names?: string[]) => [...(names ?? [])].sort();

describe('T230 contract versions', () => {
  it('releases contracts 0.68.0 with staffing and identity one minor version up', () => {
    expect(pkg.version).toBe('0.68.0');
    expect(staffing.info.version).toBe('0.2.0');
    expect(identity.info.version).toBe('0.5.0');
  });
});

describe('T230 every route', () => {
  it.each([
    ['clock-in', clockIn, 'postTimeclockClockIn', 'admin:timeclock.self'],
    ['clock-out', clockOut, 'postTimeclockClockOut', 'admin:timeclock.self'],
    ['entries', entries, 'getTimeclockEntries', 'admin:timeclock.self'],
    ['correct', correct, 'patchTimeclockEntriesById', 'admin:schedule.manage'],
    ['staff list', staffList, 'getInternalStaff', 'sys'],
    ['pin check', pinCheck, 'postInternalStaffByIdPinCheck', 'sys'],
  ])('%s is specified, with its access', (_name, operation, operationId, access) => {
    expect(operation?.operationId).toBe(operationId);
    expect(operation?.['x-access']).toBe(access);
    expect(operation?.['x-skeleton']).toBeUndefined();
  });

  it.each([
    ['correct', correct],
    ['pin check', pinCheck],
  ])('%s takes the id from the path', (_name, operation) => {
    expect(parameterOf(operation, 'id')).toMatchObject({ in: 'path', required: true });
  });

  it.each([
    ['PUT /rota', staffing.paths['/rota']?.put],
    ['GET /me/rota', staffing.paths['/me/rota']?.get],
    ['POST /tips/pools/{id}/close', staffing.paths['/tips/pools/{id}/close']?.post],
  ])('%s stays a skeleton', (_name, operation) => {
    expect(operation?.['x-skeleton']).toBe(true);
  });
});

describe('T230 punches', () => {
  it.each([
    ['clock-in', clockIn, '201'],
    ['clock-out', clockOut, '200'],
  ])('%s answers the entry or one of its errors', (_name, operation, okStatus) => {
    expect(codesOf(operation)).toEqual([okStatus, '400', '401', '403', '404', '409', '423', '503']);
    expect(jsonOf(operation?.responses[okStatus])?.$ref).toBe('#/components/schemas/TimeEntry');
  });

  it.each([
    ['clock-in', clockIn],
    ['clock-out', clockOut],
  ])('%s takes the own PIN or a person with a reason, never both', (_name, operation) => {
    expect(operation?.requestBody?.required).toBe(true);
    const body = schemaOf(staffing, jsonOf(operation?.requestBody));
    expect(body?.oneOf).toHaveLength(2);
    expect(body?.oneOf).toEqual(
      expect.arrayContaining([
        { $ref: '#/components/schemas/OwnPunch' },
        { $ref: '#/components/schemas/PunchForStaff' },
      ]),
    );
  });

  it('the own punch is only a PIN of 4 to 8 digits', () => {
    const { OwnPunch } = staffing.components.schemas;
    expect(OwnPunch?.required).toEqual(['pin']);
    expect(fieldsOf(OwnPunch)).toEqual(['pin']);
    expect(OwnPunch?.additionalProperties).toBe(false);
    expect(OwnPunch?.properties?.['pin']).toMatchObject({ type: 'string', pattern: '^\\d{4,8}$' });
  });

  it('a punch for somebody else always says why', () => {
    const { PunchForStaff } = staffing.components.schemas;
    expect(sorted(PunchForStaff?.required)).toEqual(['reason', 'staff_id']);
    expect(fieldsOf(PunchForStaff)).toEqual(['reason', 'staff_id']);
    expect(PunchForStaff?.additionalProperties).toBe(false);
    expect(PunchForStaff?.properties?.['reason']).toMatchObject({ type: 'string', minLength: 3, maxLength: 500 });
  });
});

describe('T230 record of a month', () => {
  it('needs a month and can take a person and a format', () => {
    const month = parameterOf(entries, 'month');
    expect(month).toMatchObject({ in: 'query', required: true });
    const pattern = new RegExp(month?.schema?.pattern ?? '^$');
    expect(pattern.test('2026-12')).toBe(true);
    expect(pattern.test('2026-1')).toBe(false);
    expect(pattern.test('2026-12-01')).toBe(false);

    const person = parameterOf(entries, 'staff_id');
    expect(person?.in).toBe('query');
    expect(person?.required ?? false).toBe(false);

    const format = parameterOf(entries, 'format');
    expect(format?.in).toBe('query');
    expect(format?.required ?? false).toBe(false);
    expect(format?.schema?.enum).toEqual(['json', 'csv', 'pdf']);
  });

  it('answers JSON, CSV or PDF', () => {
    expect(codesOf(entries)).toEqual(['200', '400', '401', '403', '503']);
    const ok = entries?.responses['200'];
    expect(sorted(Object.keys(ok?.content ?? {}))).toEqual(['application/json', 'application/pdf', 'text/csv']);
    expect(jsonOf(ok)?.$ref).toBe('#/components/schemas/TimeEntryList');
  });

  it('lists the entries and the people to choose from', () => {
    const { TimeEntryList, StaffName } = staffing.components.schemas;
    expect(sorted(TimeEntryList?.required)).toEqual(['items', 'people']);
    expect(TimeEntryList?.properties?.['items']).toMatchObject({
      type: 'array',
      items: { $ref: '#/components/schemas/TimeEntry' },
    });
    expect(TimeEntryList?.properties?.['people']).toMatchObject({
      type: 'array',
      items: { $ref: '#/components/schemas/StaffName' },
    });
    expect(sorted(StaffName?.required)).toEqual(['id', 'name']);
    expect(fieldsOf(StaffName)).toEqual(['id', 'name']);
  });
});

describe('T230 time entry', () => {
  const { TimeEntry } = staffing.components.schemas;
  const fields = [
    'clock_in_at',
    'clock_out_at',
    'corrects_id',
    'device_id',
    'edit_reason',
    'edited_by',
    'edited_by_name',
    'id',
    'method',
    'staff_id',
    'staff_name',
    'superseded',
  ];

  it('always has every field and no other', () => {
    expect(fieldsOf(TimeEntry)).toEqual(fields);
    expect(sorted(TimeEntry?.required)).toEqual(fields);
    expect(TimeEntry?.additionalProperties).toBe(false);
  });

  it.each(['clock_out_at', 'device_id', 'edited_by', 'edited_by_name', 'edit_reason', 'corrects_id'])(
    '%s can be null',
    (field) => {
      expect(TimeEntry?.properties?.[field]?.type).toEqual(['string', 'null']);
    },
  );

  it.each(['id', 'staff_id', 'staff_name', 'clock_in_at'])('%s is never null', (field) => {
    expect(TimeEntry?.properties?.[field]?.type).toBe('string');
  });

  it('says how it was made and if a correction replaced it', () => {
    expect(TimeEntry?.properties?.['method']?.enum).toEqual(['pin', 'app', 'owner']);
    expect(TimeEntry?.properties?.['superseded']?.type).toBe('boolean');
  });
});

describe('T230 correction', () => {
  it('answers the corrected entry or one of its errors', () => {
    expect(codesOf(correct)).toEqual(['200', '400', '401', '403', '404', '409', '503']);
    expect(jsonOf(correct?.responses['200'])?.$ref).toBe('#/components/schemas/TimeEntry');
  });

  it('needs a reason, and the times are optional', () => {
    expect(correct?.requestBody?.required).toBe(true);
    expect(jsonOf(correct?.requestBody)?.$ref).toBe('#/components/schemas/EntryCorrection');
    const { EntryCorrection } = staffing.components.schemas;
    expect(EntryCorrection?.required).toEqual(['reason']);
    expect(fieldsOf(EntryCorrection)).toEqual(['clock_in_at', 'clock_out_at', 'reason']);
    expect(EntryCorrection?.additionalProperties).toBe(false);
  });
});

describe('T230 identity unavailable', () => {
  it.each([
    ['clock-in', clockIn],
    ['clock-out', clockOut],
    ['entries', entries],
    ['correct', correct],
  ])('%s says when to try again', (_name, operation) => {
    expect(responseOf(staffing, operation, '503')?.headers?.['Retry-After']).toBeDefined();
  });
});

describe('T230 identity contract', () => {
  it('a service reads the names of the staff and nothing private', () => {
    expect(codesOf(staffList)).toEqual(['200', '401', '403']);
    const answer = schemaOf(identity, jsonOf(staffList?.responses['200']));
    expect(answer?.required).toEqual(['staff']);
    expect(answer?.properties?.['staff']?.type).toBe('array');
    const person = schemaOf(identity, answer?.properties?.['staff']?.items);
    expect(sorted(person?.required)).toEqual(['id', 'is_active', 'name']);
    expect(fieldsOf(person)).toEqual(['id', 'is_active', 'name']);
    expect(person?.properties?.['is_active']?.type).toBe('boolean');
  });

  it('a service checks one PIN', () => {
    expect(codesOf(pinCheck)).toEqual(['200', '400', '401', '403', '404']);
    expect(pinCheck?.requestBody?.required).toBe(true);
    const body = schemaOf(identity, jsonOf(pinCheck?.requestBody));
    expect(body?.required).toEqual(['pin']);
    expect(fieldsOf(body)).toEqual(['pin']);
    expect(body?.additionalProperties).toBe(false);
    expect(body?.properties?.['pin']?.pattern).toBe('^\\d{4,8}$');
  });

  it('the answer says the result, the attempts left and the end of the lock', () => {
    expect(jsonOf(pinCheck?.responses['200'])?.$ref).toBe('#/components/schemas/PinCheck');
    const { PinCheck } = identity.components.schemas;
    expect(sorted(PinCheck?.required)).toEqual(['attempts_left', 'locked_until', 'result']);
    expect(fieldsOf(PinCheck)).toEqual(['attempts_left', 'locked_until', 'result']);
    expect(PinCheck?.properties?.['result']?.enum).toEqual(['ok', 'wrong_pin', 'locked', 'no_pin']);
    expect(PinCheck?.properties?.['attempts_left']?.type).toEqual(['integer', 'null']);
    expect(PinCheck?.properties?.['locked_until']).toMatchObject({ type: ['string', 'null'], format: 'date-time' });
  });
});
