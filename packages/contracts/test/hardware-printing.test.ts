import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';
import { contractsDir, loadYaml } from './specs.js';

type Schema = {
  $ref?: string;
  type?: string | string[];
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, Schema>;
  items?: Schema;
  oneOf?: Schema[];
  anyOf?: Schema[];
  enum?: (string | null)[];
  const?: string;
  pattern?: string;
  format?: string;
  minimum?: number;
  minLength?: number;
  maxLength?: number;
};
type Content = { $ref?: string; content?: Record<string, { schema?: Schema }> };
type Operation = {
  operationId?: string;
  'x-access'?: string;
  'x-skeleton'?: boolean;
  parameters?: { name?: string; in?: string; required?: boolean }[];
  requestBody?: Content & { required?: boolean };
  responses: Record<string, Content>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const hardware = loadYaml('openapi/hardware.yaml') as unknown as Spec;
const pkg = JSON.parse(readFileSync(join(contractsDir, 'package.json'), 'utf8')) as { version: string };

const list = hardware.paths['/printers']?.get;
const add = hardware.paths['/printers']?.post;
const revoke = hardware.paths['/printers/{id}']?.delete;
const next = hardware.paths['/print-jobs/next']?.get;
const ack = hardware.paths['/print-jobs/{id}/ack']?.post;

/** The schema itself, or the named one when it is a reference. */
const schemaOf = (schema?: Schema): Schema | undefined =>
  schema?.$ref === undefined ? schema : hardware.components.schemas[schema.$ref.split('/').at(-1) ?? ''];

const jsonOf = (content?: Content) => content?.content?.['application/json']?.schema;
const codesOf = (operation?: Operation) => Object.keys(operation?.responses ?? {}).sort();
const fieldsOf = (schema?: Schema) => Object.keys(schema?.properties ?? {}).sort();
const sorted = (names?: string[]) => [...(names ?? [])].sort();
const valuesOf = (schema?: Schema) => (schema?.const === undefined ? schema?.enum : [schema.const]);

const expectExactFields = (schema: Schema | undefined, fields: string[]) => {
  expect(fieldsOf(schema)).toEqual(fields);
  expect(sorted(schema?.required)).toEqual(fields);
  expect(schema?.additionalProperties).toBe(false);
};

describe('T232 contract versions', () => {
  it('releases contracts 0.73.0 with the version of hardware', () => {
    expect(pkg.version).toBe('0.73.0');
    expect(hardware.info.version).toBe('0.3.0');
  });
});

describe('T232 every route', () => {
  it.each([
    ['list', list, 'getPrinters', 'admin:hardware.manage', ['200', '401', '403']],
    ['add', add, 'postPrinters', 'admin:hardware.manage', ['201', '400', '401', '403', '409']],
    ['revoke', revoke, 'deletePrintersById', 'admin:hardware.manage', ['204', '401', '403', '404']],
    ['next job', next, 'getPrintJobsNext', 'auth', ['200', '204', '401']],
    ['ack', ack, 'postPrintJobsByIdAck', 'auth', ['204', '400', '401', '404']],
  ])('%s is specified, with its access and its answers', (_name, operation, operationId, access, codes) => {
    expect(operation?.operationId).toBe(operationId);
    expect(operation?.['x-access']).toBe(access);
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(codesOf(operation)).toEqual(codes);
  });

  it.each([
    ['revoke', revoke],
    ['ack', ack],
  ])('%s takes the id from the path', (_name, operation) => {
    expect(operation?.parameters).toContainEqual(expect.objectContaining({ name: 'id', in: 'path', required: true }));
  });

  it.each([
    ['PUT /stations', hardware.paths['/stations']?.put],
    ['GET /stations/{id}/queue', hardware.paths['/stations/{id}/queue']?.get],
  ])('%s stays a skeleton', (_name, operation) => {
    expect(operation?.['x-skeleton']).toBe(true);
  });
});

describe('T232 printers', () => {
  it('lists the printers with their state and never a token', () => {
    const answer = schemaOf(jsonOf(list?.responses['200']));
    expect(answer?.required).toEqual(['items']);
    expect(answer?.properties?.['items']).toMatchObject({
      type: 'array',
      items: { $ref: '#/components/schemas/Printer' },
    });
    const { Printer } = hardware.components.schemas;
    expectExactFields(Printer, ['bridge_online', 'error', 'id', 'name', 'pending_jobs', 'station']);
    expect(Printer?.properties?.['bridge_online']?.type).toBe('boolean');
    expect(Printer?.properties?.['pending_jobs']?.type).toBe('integer');
    expect(Printer?.properties?.['error']?.type).toEqual(['string', 'null']);
    expect(Printer?.properties?.['error']?.enum).toEqual([
      'paper_out',
      'printer_offline',
      'printer_error',
      'bridge_offline',
      null,
    ]);
  });

  it('adds a printer from a name and a station', () => {
    expect(add?.requestBody?.required).toBe(true);
    const body = schemaOf(jsonOf(add?.requestBody));
    expectExactFields(body, ['name', 'station']);
    expect(body?.properties?.['name']).toMatchObject({ type: 'string', minLength: 1, maxLength: 40 });
    expect(body?.properties?.['station']).toMatchObject({ type: 'string', pattern: '^[a-z][a-z0-9-]{0,19}$' });
  });

  it('answers the new printer with its token', () => {
    expect(jsonOf(add?.responses['201'])?.$ref).toBe('#/components/schemas/NewPrinter');
    expectExactFields(hardware.components.schemas['NewPrinter'], ['id', 'name', 'station', 'token']);
  });
});

describe('T232 print jobs', () => {
  const { PrintJob } = hardware.components.schemas;
  const ticket = schemaOf(PrintJob?.properties?.['ticket']);

  it('gives the next job with its ticket', () => {
    expect(jsonOf(next?.responses['200'])?.$ref).toBe('#/components/schemas/PrintJob');
    expect(next?.responses['204']?.content).toBeUndefined();
    expectExactFields(PrintJob, ['created_at', 'id', 'station', 'ticket']);
    expect(PrintJob?.properties?.['created_at']).toMatchObject({ type: 'string', format: 'date-time' });
  });

  it('a ticket has what is printed and nothing about the customer', () => {
    expectExactFields(ticket, ['channel', 'items', 'number', 'table_label']);
    expect(ticket?.properties?.['number']?.type).toBe('string');
    expect(ticket?.properties?.['channel']?.enum).toEqual(['bar', 'table', 'phone']);
    expect(ticket?.properties?.['table_label']?.type).toEqual(['string', 'null']);
    const line = schemaOf(ticket?.properties?.['items']?.items);
    expect(fieldsOf(line)).toEqual(['id', 'modifiers', 'name', 'note', 'qty']);
    expect(sorted(line?.required)).toEqual(['id', 'name', 'note', 'qty']);
    expect(line?.additionalProperties).toBe(false);
    expect(line?.properties?.['qty']).toMatchObject({ type: 'integer', minimum: 1 });
    expect(line?.properties?.['note']?.type).toEqual(['string', 'null']);
  });

  it('an ack says printed, or failed with the reason', () => {
    expect(ack?.requestBody?.required).toBe(true);
    const options = (schemaOf(jsonOf(ack?.requestBody))?.oneOf ?? []).map(schemaOf);
    expect(options).toHaveLength(2);
    const printed = options.find((option) => valuesOf(option?.properties?.['status'])?.[0] === 'printed');
    const failed = options.find((option) => valuesOf(option?.properties?.['status'])?.[0] === 'failed');
    expectExactFields(printed, ['status']);
    expectExactFields(failed, ['error', 'status']);
    expect(failed?.properties?.['error']?.enum).toEqual(['paper_out', 'printer_offline', 'printer_error']);
  });
});

describe('T232 events', () => {
  const envelope = (type: string, producer: string, data: object) => ({
    id: '0b8f9d4e-5a52-4f0e-9c52-0f4f5f0a1b2c',
    type,
    occurred_at: '2026-12-22T12:00:00.000Z',
    producer,
    venue_id: 'bar-praza',
    data,
  });
  const ticket = {
    number: '12',
    channel: 'table',
    table_label: '4',
    items: [{ id: 'i1', name: 'Pulpo á feira', qty: 2, note: null }],
  };
  const itemsSent = (extra: object = {}) =>
    eventSchemas['order.items_sent'].safeParse(
      envelope('order.items_sent', 'ordering', { order_id: 'o1', item_ids: ['i1'], station: 'kitchen', ...extra }),
    ).success;
  const printFailed = (extra: object = {}) =>
    eventSchemas['print.failed'].safeParse(
      envelope('print.failed', 'hardware', { job_id: 'j1', printer_id: 'p1', error: 'paper_out', ...extra }),
    ).success;

  it('order.items_sent can carry the ticket', () => {
    expect(itemsSent()).toBe(true);
    expect(itemsSent({ ticket })).toBe(true);
    expect(itemsSent({ ticket: { ...ticket, channel: 'bar', table_label: null } })).toBe(true);
  });

  it.each([
    ['a customer name', { ...ticket, customer_name: 'Ana' }],
    ['another channel', { ...ticket, channel: 'app' }],
    ['a line without units', { ...ticket, items: [{ ...ticket.items[0], qty: 0 }] }],
  ])('order.items_sent refuses a ticket with %s', (_name, bad) => {
    expect(itemsSent({ ticket: bad })).toBe(false);
  });

  it('print.failed can name the printer and count the waiting jobs', () => {
    expect(printFailed()).toBe(true);
    expect(printFailed({ printer_name: 'Cocina', pending_jobs: 2 })).toBe(true);
    expect(printFailed({ pending_jobs: '2' })).toBe(false);
  });
});
