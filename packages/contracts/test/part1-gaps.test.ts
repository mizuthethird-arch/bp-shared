import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = {
  $ref?: string;
  type?: string;
  format?: string;
  enum?: string[];
  default?: string;
  required?: string[];
  additionalProperties?: boolean;
  minItems?: number;
  maxItems?: number;
  items?: Schema;
  properties?: Record<string, Schema>;
};
type Content = { required?: boolean; content?: Record<string, { schema?: Schema }> };
type Parameter = { name?: string; in?: string; required?: boolean; schema?: Schema };
type Operation = {
  operationId?: string;
  'x-access': string;
  'x-skeleton'?: boolean;
  parameters?: Parameter[];
  requestBody?: Content;
  responses: Record<string, Content>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const ops = loadYaml('openapi/ops.yaml') as unknown as Spec;
const booking = loadYaml('openapi/booking.yaml') as unknown as Spec;
const setFlag = ops.paths['/feature-flags/{key}']?.['patch'];
const week = booking.paths['/reservations/week']?.['get'];
const rsvps = booking.paths['/events/{id}/rsvps']?.['get'];

const refOf = (content?: Content) => content?.content?.['application/json']?.schema?.$ref;
const parameterOf = (operation: Operation | undefined, name: string) =>
  operation?.parameters?.find((parameter) => parameter.name === name);
const expectFields = (schema: Schema | undefined, fields: string[]) => {
  expect(Object.keys(schema?.properties ?? {}).sort()).toEqual([...fields].sort());
  expect([...(schema?.required ?? [])].sort()).toEqual([...fields].sort());
};

describe('part 1 gaps', () => {
  it('moves ops and booking one minor version up', () => {
    expect(ops.info.version).toBe('0.6.0');
    expect(booking.info.version).toBe('0.5.0');
  });

  it.each([
    ['set a flag', setFlag, 'patchFeatureFlagsByKey', 'admin:settings.manage', ['200', '400', '401', '403', '404']],
    ['week', week, 'getReservationsWeek', 'admin:reservations.manage', ['200', '401', '403', '422']],
    ['rsvps', rsvps, 'getEventsByIdRsvps', 'admin:reservations.manage', ['200', '401', '403', '422']],
  ])('%s is specified, with its access and its answers', (_name, operation, operationId, access, codes) => {
    expect(operation?.operationId).toBe(operationId);
    expect(operation?.['x-access']).toBe(access);
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {}).sort()).toEqual(codes);
  });
});

describe('PATCH /feature-flags/{key}', () => {
  it('takes the key in the path and gives the flag back', () => {
    expect(parameterOf(setFlag, 'key')).toMatchObject({ in: 'path', required: true });
    expect(setFlag?.requestBody?.required).toBe(true);
    expect(refOf(setFlag?.requestBody)).toBe('#/components/schemas/FeatureFlagChange');
    expect(refOf(setFlag?.responses['200'])).toBe('#/components/schemas/FeatureFlag');
  });

  it('takes only enabled', () => {
    const change = ops.components.schemas['FeatureFlagChange'];
    expectFields(change, ['enabled']);
    expect(change?.properties?.['enabled']?.type).toBe('boolean');
    expect(change?.additionalProperties).toBe(false);
  });
});

describe('GET /reservations/week', () => {
  const schemas = booking.components.schemas;

  it('needs a date and gives the week', () => {
    expect(parameterOf(week, 'date')).toMatchObject({ in: 'query', required: true, schema: { format: 'date' } });
    expect(refOf(week?.responses['200'])).toBe('#/components/schemas/ReservationWeek');
    expect(refOf(week?.responses['422'])).toBe('#/components/schemas/Error');
  });

  it('has exactly seven days', () => {
    expectFields(schemas['ReservationWeek'], ['from', 'to', 'capacity', 'days']);
    expect(schemas['ReservationWeek']?.properties?.['days']).toMatchObject({
      type: 'array',
      minItems: 7,
      maxItems: 7,
      items: { $ref: '#/components/schemas/ReservationWeekDay' },
    });
  });

  it('has the totals and the reservations of each day', () => {
    expectFields(schemas['ReservationWeekDay'], ['date', 'count', 'pending', 'people', 'items']);
    expect(schemas['ReservationWeekDay']?.properties?.['items']?.items?.$ref).toBe(
      '#/components/schemas/ReservationWeekItem',
    );
  });

  it('never carries a phone or a note', () => {
    expectFields(schemas['ReservationWeekItem'], ['id', 'status', 'name', 'party_size', 'starts_at']);
    expect(schemas['ReservationWeekItem']?.additionalProperties).toBe(false);
  });
});

describe('GET /events/{id}/rsvps', () => {
  it('takes json or csv, json by default', () => {
    const format = parameterOf(rsvps, 'format');
    expect(format?.in).toBe('query');
    expect(format?.required ?? false).toBe(false);
    expect(format?.schema).toMatchObject({ type: 'string', enum: ['json', 'csv'], default: 'json' });
  });

  it('gives the list as json and as csv text', () => {
    expect(refOf(rsvps?.responses['200'])).toBe('#/components/schemas/RsvpList');
    expect(rsvps?.responses['200']?.content?.['text/csv']?.schema?.type).toBe('string');
    expect(refOf(rsvps?.responses['422'])).toBe('#/components/schemas/Error');
  });
});
