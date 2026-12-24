import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';
import { loadYaml } from './specs.js';

type Schema = { required?: string[]; enum?: string[]; pattern?: string; properties?: Record<string, Schema> };
type Operation = { 'x-access'?: string; 'x-skeleton'?: boolean; responses: Record<string, unknown> };
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const payments = loadYaml('openapi/payments.yaml') as unknown as Spec;

const envelope = (type: string, producer: string, data: unknown) => ({
  id: randomUUID(),
  type,
  occurred_at: '2026-12-21T12:00:00.000Z',
  producer,
  venue_id: 'venue-1',
  data,
});

describe('T224 saved cards contract', () => {
  it('payments opens the setup session of the signed-in customer', () => {
    const operation = payments.paths['/me/payment-methods/setup']?.post;
    expect(operation?.['x-access']).toBe('auth');
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(['201', '401', '503']);
    expect(payments.components.schemas.CardSetup?.required).toEqual(['setup_id', 'redirect_url']);
    
    expect(payments.info.version).toBe('0.11.0');
  });

  it('the setup webhook carries only the provider reference, brand and last 4', () => {
    const setup = payments.components.schemas.SetupWebhook;
    expect(setup?.properties?.type?.enum).toEqual(['setup.succeeded']);
    const card = setup?.properties?.data?.properties?.payment_method;
    expect(card?.required).toEqual(['id', 'brand', 'last4']);
    expect(card?.properties?.last4?.pattern).toBe('^[0-9]{4}$');
  });

  it('payments lists and removes the saved cards of the signed-in customer', () => {
    const list = payments.paths['/me/payment-methods']?.get;
    const remove = payments.paths['/me/payment-methods/{id}']?.delete;
    expect(list?.['x-access']).toBe('auth');
    expect(remove?.['x-access']).toBe('auth');
    expect(Object.keys(list?.responses ?? {})).toEqual(['200', '401']);
    expect(Object.keys(remove?.responses ?? {})).toEqual(['204', '401', '404']);
    expect(payments.components.schemas.SavedPaymentMethod?.required).toEqual(['id', 'brand', 'last4', 'created_at']);
  });

  it('payment_method.saved comes from payments with no card number', () => {
    const data = { customer_id: 'user-1', provider_pm_id: 'pm_1', brand: 'visa', last4: '4242' };
    expect(eventSchemas['payment_method.saved'].parse(envelope('payment_method.saved', 'payments', data)).data).toEqual(data);
    const withNumber = { ...data, number: '4242424242424242' };
    expect(eventSchemas['payment_method.saved'].safeParse(envelope('payment_method.saved', 'payments', withNumber)).success).toBe(false);
  });

  it('payment_method.removed comes from payments', () => {
    const data = { customer_id: 'user-1', provider_pm_id: 'pm_1' };
    const schema = eventSchemas['payment_method.removed'];
    expect(schema.parse(envelope('payment_method.removed', 'payments', data)).data).toEqual(data);
    expect(schema.safeParse(envelope('payment_method.removed', 'customers', data)).success).toBe(false);
  });
});
