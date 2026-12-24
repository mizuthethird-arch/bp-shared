import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Property = { type?: string | string[]; pattern?: string; description?: string };
type Schema = { required?: string[]; additionalProperties?: boolean; properties?: Record<string, Property> };
type Content = { headers?: Record<string, unknown>; content?: Record<string, { schema?: { $ref?: string } }> };
type Parameter = { $ref?: string; name?: string; in?: string; required?: boolean };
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
  components: { schemas: Record<string, Schema> };
};

const booking = loadYaml('openapi/booking.yaml') as unknown as Spec;
const venue = loadYaml('openapi/venue.yaml') as unknown as Spec;
const ordering = loadYaml('openapi/ordering.yaml') as unknown as Spec;

const rotate = booking.paths['/tables/{id}/qr']?.post;
const read = booking.paths['/qr/{token}']?.get;
const resolve = booking.paths['/internal/qr/{token}']?.get;
const table = venue.paths['/internal/venue/tables/{id}']?.get;
const order = ordering.paths['/qr/{token}/orders']?.post;

const bodyOf = (content?: Content) => content?.content?.['application/json']?.schema?.$ref;
const codesOf = (operation?: Operation) => Object.keys(operation?.responses ?? {});

describe('T229 contract versions', () => {
  it('moves the three contracts one minor version', () => {
    expect(booking.info.version).toBe('0.3.0');
    expect(venue.info.version).toBe('0.10.0');
    expect(ordering.info.version).toBe('0.16.0');
  });
});

describe('T229 every route', () => {
  it.each([
    ['rotate', rotate, 'postTablesByIdQr', 'admin:settings.manage', 'id'],
    ['read', read, 'getQrByToken', 'pub', 'token'],
    ['resolve', resolve, 'getInternalQrByToken', 'sys', 'token'],
    ['table', table, 'getInternalVenueTable', 'sys', 'id'],
    ['order', order, 'postQrByTokenOrders', 'pub', 'token'],
  ])('%s is specified, with its access and its path parameter', (_name, operation, operationId, access, parameter) => {
    expect(operation?.operationId).toBe(operationId);
    expect(operation?.['x-access']).toBe(access);
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(operation?.parameters).toContainEqual(expect.objectContaining({ name: parameter, in: 'path', required: true }));
  });
});

describe('T229 booking contract', () => {
  it('a manager creates or rotates the QR of a table', () => {
    expect(codesOf(rotate)).toEqual(['201', '401', '403', '404', '503']);
    expect(bodyOf(rotate?.responses['201'])).toBe('#/components/schemas/TableQr');
    expect(rotate?.responses['503']?.headers?.['Retry-After']).toBeDefined();
  });

  it('anyone reads the table of a QR', () => {
    expect(codesOf(read)).toEqual(['200', '404', '410', '429', '503']);
    expect(bodyOf(read?.responses['200'])).toBe('#/components/schemas/QrTable');
  });

  it('a service resolves a QR', () => {
    expect(codesOf(resolve)).toEqual(['200', '401', '403', '404', '410', '503']);
    expect(bodyOf(resolve?.responses['200'])).toBe('#/components/schemas/QrTable');
  });

  it('only the answer of a rotation has the token, 128 random bits in hex', () => {
    const { TableQr, QrTable } = booking.components.schemas;
    expect(TableQr?.required).toEqual(['table_id', 'table_label', 'token', 'url']);
    expect(Object.keys(TableQr?.properties ?? {})).toEqual(['table_id', 'table_label', 'token', 'url']);
    expect(TableQr?.additionalProperties).toBe(false);
    expect(TableQr?.properties?.['token']?.pattern).toBe('^[0-9a-f]{32}$');
    expect(QrTable?.required).toEqual(['table_id', 'table_label', 'zone_name']);
    expect(Object.keys(QrTable?.properties ?? {})).toEqual(['table_id', 'table_label', 'zone_name']);
    expect(QrTable?.additionalProperties).toBe(false);
  });
});

describe('T229 venue contract', () => {
  it('a service reads one table', () => {
    expect(codesOf(table)).toEqual(['200', '401', '403', '404']);
    expect(bodyOf(table?.responses['200'])).toBe('#/components/schemas/VenueTable');
    const { VenueTable } = venue.components.schemas;
    expect(VenueTable?.required).toEqual(['id', 'label', 'zone_name', 'is_active']);
    expect(VenueTable?.additionalProperties).toBe(false);
    expect(VenueTable?.properties?.['is_active']?.type).toBe('boolean');
  });
});

describe('T229 ordering contract', () => {
  it('a guest orders from the QR with an Idempotency-Key', () => {
    expect(order?.parameters).toContainEqual({ $ref: '#/components/parameters/IdempotencyKey' });
    expect(codesOf(order)).toEqual(['201', '400', '404', '409', '410', '422', '429', '503']);
    expect(order?.requestBody?.required).toBe(true);
    expect(bodyOf(order?.requestBody)).toBe('#/components/schemas/QrOrder');
    expect(bodyOf(order?.responses['201'])).toBe('#/components/schemas/PlacedOrder');
    expect(order?.responses['201']?.headers?.['Set-Cookie']).toBeDefined();
  });

  it('the order has no pickup, payment mode, table or price', () => {
    const { QrOrder } = ordering.components.schemas;
    expect([...(QrOrder?.required ?? [])].sort()).toEqual(['customer_name', 'items']);
    expect(QrOrder?.additionalProperties).toBe(false);
    expect(Object.keys(QrOrder?.properties ?? {}).sort()).toEqual([
      'customer_email',
      'customer_name',
      'customer_phone',
      'items',
      'locale',
      'notes',
      'promo_code',
    ]);
  });

  it('a quote can price a table cart', () => {
    expect(ordering.components.schemas['QuoteRequest']?.properties?.['pickup']?.description).toContain('"table"');
  });

  it('a console card always says its table, null for other orders', () => {
    const { ConsoleCard } = ordering.components.schemas;
    expect(ConsoleCard?.required).toContain('table_label');
    expect(ConsoleCard?.properties?.['table_label']?.type).toEqual(['string', 'null']);
  });
});
