import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';
import { loadYaml } from './specs.js';

type Schema = { required?: string[]; enum?: string[]; properties?: Record<string, { enum?: string[]; default?: string }> };
type Operation = {
  'x-access'?: string;
  'x-skeleton'?: boolean;
  parameters?: { $ref?: string; name?: string; schema?: { enum?: string[]; pattern?: string } }[];
  responses: Record<string, unknown>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema & { allOf?: Schema[] }> };
};

const payments = loadYaml('openapi/payments.yaml') as unknown as Spec;
const ordering = loadYaml('openapi/ordering.yaml') as unknown as Spec;
const schemas = payments.components.schemas;

const envelope = (type: string, producer: string, data: unknown) => ({
  id: randomUUID(),
  type,
  occurred_at: '2026-12-21T12:00:00.000Z',
  producer,
  venue_id: 'venue-1',
  data,
});

describe('T222 online payments contract', () => {
  it('serves the payment session of an order to anyone, no longer a skeleton', () => {
    const operation = payments.paths['/orders/{id}/payment-intent']?.post;
    expect(operation?.['x-access']).toBe('pub');
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(['200', '404']);
    expect(schemas.PaymentSession?.required).toEqual([
      'session_id', 'order_id', 'status', 'amount_cents', 'currency', 'redirect_url',
    ]);
    expect(schemas.PaymentSession?.properties?.currency?.enum).toEqual(['EUR']);
  });

  it('takes the signed webhook of the payments simulator only', () => {
    const operation = payments.paths['/webhooks/payments/{provider}']?.post;
    expect(operation?.['x-access']).toBe('hook');
    expect(operation?.['x-skeleton']).toBeUndefined();
    const provider = operation?.parameters?.find((parameter) => parameter.name === 'provider');
    const signature = operation?.parameters?.find((parameter) => parameter.name === 'X-Sim-Signature');
    expect(provider?.schema?.enum).toEqual(['sim']);
    expect(signature?.schema?.pattern).toBe('^t=[0-9]+,v1=[0-9a-f]{64}$');
    expect(Object.keys(operation?.responses ?? {})).toEqual(['200', '400', '401', '404']);
    expect(schemas.PaymentWebhook?.required).toEqual(['id', 'type', 'created', 'data']);
    expect(schemas.PaymentWebhook?.properties?.type?.enum).toEqual(['payment.succeeded', 'payment.failed', 'refund.succeeded']);
    expect(schemas.OnlineMethod?.enum).toEqual(['card', 'bizum', 'wallet']);
  });

  it('stores online methods on payments and refunds but takes only counter methods by hand', () => {
    expect(schemas.PaymentMethod?.enum).toEqual(['cash', 'card_terminal']);
    expect(schemas.StoredPaymentMethod?.enum).toEqual(['cash', 'card_terminal', 'card_online', 'bizum', 'wallet', 'gift_card']);
  });

  it('refunds online payments through the provider and answers its failure', () => {
    const operation = payments.paths['/payments/{id}/refunds']?.post;
    expect(Object.keys(operation?.responses ?? {})).toContain('502');
    expect(payments.info.version).toMatch(/^0\./);
  });

  it('lets a customer place an order to pay online, at the counter by default', () => {
    const place = ordering.components.schemas.PlaceOrder?.allOf?.[1];
    expect(place?.properties?.payment_mode?.enum).toEqual(['at_pickup', 'online']);
    expect(place?.properties?.payment_mode?.default).toBe('at_pickup');
    expect(ordering.info.version).toBe('0.17.0');
  });

  it('payment.requested asks payments for a session of whole cents', () => {
    const schema = eventSchemas['payment.requested'];
    const data = { order_id: 'ord-1', amount_cents: 1250 };
    expect(schema.parse(envelope('payment.requested', 'ordering', data)).data).toEqual(data);
    expect(schema.safeParse(envelope('payment.requested', 'ordering', { order_id: 'ord-1', amount_cents: 0 })).success).toBe(false);
    expect(schema.safeParse(envelope('payment.requested', 'payments', data)).success).toBe(false);
  });

  it('payment.refund_requested names the payment, the amount and why', () => {
    const schema = eventSchemas['payment.refund_requested'];
    const data = { order_id: 'ord-1', payment_id: 'pay-1', amount_cents: 1250, reason: 'payment_after_timeout' };
    expect(schema.parse(envelope('payment.refund_requested', 'ordering', data)).data).toEqual(data);
    expect(schema.safeParse(envelope('payment.refund_requested', 'ordering', { ...data, reason: undefined })).success).toBe(false);
  });
});
