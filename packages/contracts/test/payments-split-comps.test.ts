import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = { required?: string[]; properties?: Record<string, unknown>; oneOf?: Schema[]; enum?: string[] };
type Operation = { 'x-access'?: string; 'x-skeleton'?: boolean; parameters?: { $ref: string }[]; responses: Record<string, unknown> };
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const payments = loadYaml('openapi/payments.yaml') as unknown as Spec;
const asyncapi = loadYaml('asyncapi.yaml') as {
  channels: Record<string, unknown>;
  operations: Record<string, unknown>;
  components: { messages: Record<string, { payload: { properties: { data: { required: string[] } } } }> };
};
const schemas = payments.components.schemas;

describe('T131 payments split, comps and bill', () => {
  it('moves payments.yaml to 0.3.0', () => {
    expect(payments.info.version).toBe('0.3.0');
  });

  it.each([
    ['/orders/{id}/bill', 'get', 'admin:payments.collect'],
    ['/orders/{id}/split', 'post', 'admin:payments.collect'],
    ['/orders/{id}/split', 'delete', 'admin:payments.collect'],
    ['/orders/{id}/comps', 'post', 'admin:payments.comp'],
  ])('has %s %s for %s and is no longer a skeleton', (path, method, access) => {
    const operation = payments.paths[path]?.[method];
    expect(operation?.['x-access']).toBe(access);
    expect(operation?.['x-skeleton']).toBeUndefined();
  });

  it('asks an Idempotency-Key for split and comps', () => {
    for (const path of ['/orders/{id}/split', '/orders/{id}/comps']) {
      const refs = payments.paths[path]?.post?.parameters?.map((parameter) => parameter.$ref);
      expect(refs).toContain('#/components/parameters/IdempotencyKey');
    }
  });

  it('answers the refusals a caller must handle', () => {
    expect(Object.keys(payments.paths['/orders/{id}/split']?.post?.responses ?? {})).toEqual(
      expect.arrayContaining(['201', '400', '401', '403', '404', '409', '422', '503']),
    );
    expect(Object.keys(payments.paths['/orders/{id}/comps']?.post?.responses ?? {})).toEqual(
      expect.arrayContaining(['201', '400', '401', '403', '404', '409', '422', '503']),
    );
    expect(Object.keys(payments.paths['/orders/{id}/payments']?.post?.responses ?? {})).toContain('409');
  });

  it('has three split modes and three comp kinds', () => {
    expect(schemas.SplitInput?.oneOf).toHaveLength(3);
    expect(schemas.CompInput?.oneOf).toHaveLength(3);
    expect(schemas.CompReason?.enum).toEqual(['regular_customer', 'long_wait', 'bar_error', 'staff']);
  });

  it('lets a payment name the split part it settles', () => {
    expect(Object.keys(schemas.PaymentInput?.properties ?? {})).toContain('split_part_id');
    expect(schemas.Payment?.required).toContain('split_part_id');
  });

  it('shows the total, paid, comped and due of a bill with its lines and open split', () => {
    expect(schemas.Bill?.required).toEqual([
      'order_id', 'total_cents', 'paid_cents', 'comped_cents', 'due_cents', 'items', 'comps', 'split',
    ]);
  });

  it('publishes payment.comped from payments, for ordering and reports', () => {
    expect(asyncapi.channels['payment.comped']).toBeDefined();
    expect(asyncapi.operations.paymentsPublishPaymentComped).toBeDefined();
    expect(asyncapi.operations.orderingConsumePaymentComped).toBeDefined();
    expect(asyncapi.operations.reportsConsumePaymentComped).toBeDefined();
    expect(asyncapi.components.messages['payment.comped']?.payload.properties.data.required).toEqual([
      'comp_id', 'order_id', 'kind', 'amount_cents', 'reason', 'settled',
    ]);
  });
});
