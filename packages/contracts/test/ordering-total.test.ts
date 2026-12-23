import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = { additionalProperties?: boolean; required?: string[]; properties?: Record<string, unknown> };
type Operation = {
  operationId?: string;
  'x-access'?: string;
  parameters?: { name: string; in: string }[];
  responses: Record<string, { content?: Record<string, { schema?: { $ref?: string } }> }>;
};
type Spec = { paths: Record<string, Record<string, Operation>>; components: { schemas: Record<string, Schema> } };

const ordering = loadYaml('openapi/ordering.yaml') as unknown as Spec;
const get = ordering.paths['/internal/orders/{id}/total']?.get;
const total = ordering.components.schemas.OrderTotal;

describe('T130 GET /internal/orders/{id}/total', () => {
  it('is for services only and takes the order id in the path', () => {
    expect(get?.operationId).toBe('getInternalOrdersByIdTotal');
    expect(get?.['x-access']).toBe('sys');
    expect((get?.parameters ?? []).map((parameter) => `${parameter.in}:${parameter.name}`)).toEqual(['path:id']);
  });

  it('answers the venue, the total and the lines of the order', () => {
    expect(get?.responses['200']?.content?.['application/json']?.schema?.$ref).toBe('#/components/schemas/OrderTotal');
    expect(Object.keys(total?.properties ?? {}).sort()).toEqual(['items', 'number', 'order_id', 'status', 'total_cents', 'venue_id']);
    expect(total?.required?.slice().sort()).toEqual(['items', 'number', 'order_id', 'status', 'total_cents', 'venue_id']);
    expect(total?.additionalProperties).toBe(false);
  });

  it('refuses a missing token, a wrong scope and an unknown order', () => {
    expect(get?.responses['401']).toBeDefined();
    expect(get?.responses['403']).toBeDefined();
    expect(get?.responses['404']).toBeDefined();
  });
});
