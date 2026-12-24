import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';
import { loadYaml } from './specs.js';

type Schema = { required?: string[]; additionalProperties?: boolean; properties?: Record<string, { minimum?: number; enum?: string[] }> };
type Operation = { 'x-access'?: string; 'x-skeleton'?: boolean; responses: Record<string, unknown> };
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const growth = loadYaml('openapi/growth.yaml') as unknown as Spec;
const ordering = loadYaml('openapi/ordering.yaml') as unknown as Spec;

describe('T227 promo codes contract', () => {
  it('the owner creates a code and a duplicate answers 409', () => {
    const operation = growth.paths['/promotions']?.post;
    expect(operation?.['x-access']).toBe('admin:growth.manage');
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(['201', '400', '401', '403', '409']);
    expect(growth.components.schemas.PromotionInput?.required).toEqual(['code', 'kind', 'value']);
    expect(growth.components.schemas.PromotionInput?.properties?.['kind']?.enum).toEqual(['percent', 'fixed']);
  });

  it('the public check and the internal evaluate answer the same discount', () => {
    const check = growth.paths['/orders/quote/promo']?.post;
    const evaluate = growth.paths['/internal/promotions/evaluate']?.post;
    expect(check?.['x-access']).toBe('pub');
    expect(evaluate?.['x-access']).toBe('sys');
    expect(Object.keys(check?.responses ?? {})).toEqual(['200', '400', '409']);
    expect(Object.keys(evaluate?.responses ?? {})).toEqual(['200', '400', '401', '403', '409']);
    expect(growth.components.schemas.PromoDiscount?.required).toEqual(['promotion_id', 'code', 'discount_cents', 'total_cents']);
    expect(growth.info.version).toBe('0.7.0');
  });

  it('the quote takes a promo code and answers the discount and its warnings', () => {
    expect(ordering.components.schemas.QuoteRequest?.properties).toHaveProperty('promo_code');
    expect(ordering.components.schemas.OrderQuote?.required).toEqual([
      'items', 'subtotal_cents', 'discount_cents', 'total_cents', 'pickup_at', 'warnings',
    ]);
  });

  it('order.created tells growth which promotion the order used', () => {
    const data = {
      order_id: 'o-1', number: 7, channel: 'app', total_cents: 900, pickup_at: '2026-12-21T12:00:00.000Z',
      promotion_id: randomUUID(), discount_cents: 100,
    };
    const envelope = { id: randomUUID(), type: 'order.created', occurred_at: '2026-12-21T12:00:00.000Z', producer: 'ordering', venue_id: 'v', data };
    expect(eventSchemas['order.created'].parse(envelope).data).toMatchObject({ discount_cents: 100 });
    expect(eventSchemas['order.created'].safeParse({ ...envelope, data: { ...data, discount_cents: '1' } }).success).toBe(false);
  });
});
