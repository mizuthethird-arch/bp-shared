import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Response = { content?: { 'application/json'?: { schema?: unknown } } };
type Operation = {
  operationId: string;
  'x-access': string;
  'x-skeleton'?: boolean;
  parameters?: Array<{ $ref?: string; name?: string }>;
  responses: Record<string, Response>;
};
type Spec = { paths: Record<string, Record<string, Operation>>; components: { schemas: Record<string, unknown> } };

const ordering = loadYaml('openapi/ordering.yaml') as unknown as Spec;
const catalog = loadYaml('openapi/catalog.yaml') as unknown as Spec;
const operations = Object.values(ordering.paths).flatMap((methods) => Object.values(methods));
const find = (operationId: string): Operation => {
  const operation = operations.find((item) => item.operationId === operationId);
  if (operation === undefined) throw new Error(`${operationId} is missing from ordering.yaml`);
  return operation;
};

describe('ordering T110 operations', () => {
  it.each([
    ['postOrdersQuote', '200', 'pub'],
    ['postOrders', '201', 'pub'],
    ['getOrdersById', '200', 'pub'],
    ['postOrdersByIdStatus', '200', 'admin:console.status'],
    ['postOrdersByIdCancel', '200', 'admin:orders.cancel'],
  ])('%s answers %s with a body and keeps access %s', (operationId, status, access) => {
    const operation = find(operationId);
    expect(operation['x-skeleton']).toBeUndefined();
    expect(operation['x-access']).toBe(access);
    expect(operation.responses[status]?.content?.['application/json']?.schema).toBeDefined();
  });

  it.each(['postOrdersQuote', 'postOrders'])('%s declares the 409 refusals and a 400', (operationId) => {
    expect(Object.keys(find(operationId).responses)).toEqual(expect.arrayContaining(['400', '409']));
  });

  it('postOrders needs an Idempotency-Key and is rate limited', () => {
    const operation = find('postOrders');
    expect(operation.parameters).toContainEqual({ $ref: '#/components/parameters/IdempotencyKey' });
    expect(Object.keys(operation.responses)).toContain('429');
  });

  it.each(['postOrdersByIdStatus', 'postOrdersByIdCancel'])('%s declares 401, 403, 404 and 409', (operationId) => {
    expect(Object.keys(find(operationId).responses)).toEqual(expect.arrayContaining(['401', '403', '404', '409']));
  });

  it('getOrdersById answers 404 for a wrong token', () => {
    expect(Object.keys(find('getOrdersById').responses)).toContain('404');
  });

  it('declares the order schemas', () => {
    expect(Object.keys(ordering.components.schemas)).toEqual(
      expect.arrayContaining(['CartLine', 'OrderQuote', 'PlacedOrder', 'OrderDetail']),
    );
  });

  it('lists every field of a placed order in one strict schema, so a validator accepts it', () => {
    const schemas = ordering.components.schemas as Record<string, { properties?: Record<string, unknown>; allOf?: unknown }>;
    const placed = schemas['PlacedOrder'];
    expect(placed?.allOf).toBeUndefined();
    expect(Object.keys(placed?.properties ?? {})).toEqual([...Object.keys(schemas['OrderDetail']?.properties ?? {}), 'tracking_token']);
  });

  it('gives every public menu variant its id so a cart can name it', () => {
    const item = catalog.components.schemas['MenuItem'] as {
      properties: { variants: { items: { required: string[] } } };
    };
    expect(item.properties.variants.items.required).toContain('id');
  });
});
