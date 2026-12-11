import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = {
  type?: string | string[];
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, Schema & { $ref?: string }>;
  items?: Schema & { $ref?: string };
};
type Operation = {
  'x-access'?: string;
  parameters?: { name: string; in: string; required?: boolean; schema?: Schema & { maximum?: number } }[];
  responses: Record<string, { content?: Record<string, { schema?: { $ref?: string } }> }>;
};
type Spec = { paths: Record<string, Record<string, Operation>>; components: { schemas: Record<string, Schema> } };

const ordering = loadYaml('openapi/ordering.yaml') as unknown as Spec;
const schemas = ordering.components.schemas;
const get = ordering.paths['/internal/orders/history']?.get;
const fields = (name: string) => Object.keys(schemas[name]?.properties ?? {}).sort();

describe('T127 GET /internal/orders/history', () => {
  it('is for services only and pages by cursor', () => {
    expect(get?.['x-access']).toBe('sys');
    const names = (get?.parameters ?? []).map((parameter) => `${parameter.in}:${parameter.name}`).sort();
    expect(names).toEqual(['query:after', 'query:limit']);
    expect(get?.parameters?.find((parameter) => parameter.name === 'limit')?.schema?.maximum).toBe(500);
  });

  it('answers a page of orders with their lines', () => {
    expect(get?.responses['200']?.content?.['application/json']?.schema?.$ref).toBe(
      '#/components/schemas/OrderHistoryPage',
    );
    expect(fields('OrderHistoryPage')).toEqual(['next_cursor', 'orders']);
    expect(schemas.OrderHistoryPage?.properties?.orders?.items?.$ref).toBe('#/components/schemas/OrderHistoryEntry');
    expect(fields('OrderHistoryEntry')).toEqual(
      [
        'business_date',
        'channel',
        'items',
        'number',
        'order_id',
        'pickup_at',
        'placed_at',
        'ready_at',
        'status',
        'total_cents',
        'venue_id',
      ].sort(),
    );
    expect(schemas.OrderHistoryEntry?.additionalProperties).toBe(false);
  });

  it('refuses a staff cookie and a missing token', () => {
    expect(get?.responses['401']).toBeDefined();
    expect(get?.responses['403']).toBeDefined();
  });
});