import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = {
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, Schema & { $ref?: string }>;
  items?: { $ref?: string };
};
type Operation = {
  'x-access'?: string;
  'x-skeleton'?: boolean;
  parameters?: { name: string; in: string; schema?: { maximum?: number; default?: number } }[];
  responses: Record<string, { content?: Record<string, { schema?: { $ref?: string } }> }>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const payments = loadYaml('openapi/payments.yaml') as unknown as Spec;
const schemas = payments.components.schemas;
const get = payments.paths['/internal/payments/history']?.get;
const fields = (name: string) => Object.keys(schemas[name]?.properties ?? {}).sort();

describe('T134 GET /internal/payments/history', () => {
  it('moves payments.yaml to 0.6.0 or later', () => {
    expect(Number(payments.info.version.split('.')[1])).toBeGreaterThanOrEqual(6);
  });

  it('is for services only and pages by cursor', () => {
    expect(get?.['x-access']).toBe('sys');
    expect(get?.['x-skeleton']).toBeUndefined();
    const names = (get?.parameters ?? []).map((parameter) => `${parameter.in}:${parameter.name}`).sort();
    expect(names).toEqual(['query:after', 'query:limit']);
    const limit = get?.parameters?.find((parameter) => parameter.name === 'limit')?.schema;
    expect(limit?.maximum).toBe(500);
    expect(limit?.default).toBe(500);
  });

  it('answers a page of payments with their refunds', () => {
    expect(get?.responses['200']?.content?.['application/json']?.schema?.$ref).toBe(
      '#/components/schemas/PaymentHistoryPage',
    );
    expect(fields('PaymentHistoryPage')).toEqual(['next_cursor', 'payments']);
    expect(schemas.PaymentHistoryPage?.properties?.payments?.items?.$ref).toBe(
      '#/components/schemas/PaymentHistoryEntry',
    );
    expect(fields('PaymentHistoryEntry')).toEqual(
      [
        'amount_cents',
        'business_date',
        'change_cents',
        'created_at',
        'method',
        'order_id',
        'payment_id',
        'refunds',
        'venue_id',
      ].sort(),
    );
    expect(fields('PaymentHistoryRefund')).toEqual(['amount_cents', 'business_date', 'created_at', 'refund_id']);
    expect(schemas.PaymentHistoryEntry?.additionalProperties).toBe(false);
    expect(schemas.PaymentHistoryRefund?.additionalProperties).toBe(false);
  });

  it('refuses a missing token, a staff cookie and a bad page request', () => {
    for (const status of ['401', '403', '422']) expect(get?.responses[status]).toBeDefined();
  });
});
