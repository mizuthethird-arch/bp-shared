import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = { required?: string[]; properties?: Record<string, { maxLength?: number; minLength?: number }> };
type Operation = { 'x-access'?: string; 'x-skeleton'?: boolean; parameters?: { $ref: string }[]; responses: Record<string, unknown> };
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const payments = loadYaml('openapi/payments.yaml') as unknown as Spec;
const asyncapi = loadYaml('asyncapi.yaml') as {
  components: { messages: Record<string, { payload: { properties: { data: { required: string[] } } } }> };
};
const schemas = payments.components.schemas;

describe('T132 payments refunds', () => {
  it('moves payments.yaml to 0.4.0', () => {
    expect(payments.info.version).toBe('0.4.0');
  });

  it('has POST /payments/{id}/refunds for payments.refund, no longer a skeleton', () => {
    const operation = payments.paths['/payments/{id}/refunds']?.post;
    expect(operation?.['x-access']).toBe('admin:payments.refund');
    expect(operation?.['x-skeleton']).toBeUndefined();
  });

  it('asks an Idempotency-Key and answers the refusals a caller must handle', () => {
    const operation = payments.paths['/payments/{id}/refunds']?.post;
    expect(operation?.parameters?.map((parameter) => parameter.$ref)).toContain('#/components/parameters/IdempotencyKey');
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['201', '400', '401', '403', '404', '409', '422']),
    );
  });

  it('takes whole cents and a reason', () => {
    expect(schemas.RefundInput?.required).toEqual(['amount_cents', 'reason']);
    expect(schemas.RefundInput?.properties?.reason?.maxLength).toBe(200);
  });

  it('shows who refunded what, when and why', () => {
    expect(schemas.Refund?.required).toEqual([
      'id', 'payment_id', 'order_id', 'method', 'amount_cents', 'reason', 'refunded_by', 'refunded_by_name', 'created_at',
    ]);
  });

  it('lets a payment and an order say how much was refunded', () => {
    expect(schemas.Payment?.required).toContain('refunded_cents');
    expect(schemas.OrderPayments?.required).toContain('refunded_cents');
  });

  it('publishes payment.refunded with the order and the method', () => {
    expect(asyncapi.components.messages['payment.refunded']?.payload.properties.data.required).toEqual([
      'refund_id', 'payment_id', 'order_id', 'method', 'amount_cents',
    ]);
  });
});
