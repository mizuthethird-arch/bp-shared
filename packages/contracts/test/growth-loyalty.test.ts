import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';
import { loadYaml } from './specs.js';

type Schema = { required?: string[]; properties?: Record<string, { minimum?: number; maximum?: number }> };
type Operation = { 'x-access'?: string; 'x-skeleton'?: boolean; responses: Record<string, unknown> };
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const growth = loadYaml('openapi/growth.yaml') as unknown as Spec;
const customers = loadYaml('openapi/customers.yaml') as unknown as Spec;

describe('T226 loyalty stamp card contract', () => {
  it('growth serves the stamp card of the signed-in customer', () => {
    const operation = growth.paths['/me/loyalty']?.get;
    expect(operation?.['x-access']).toBe('auth');
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(['200', '401']);
    expect(customers.paths['/me/loyalty']).toBeUndefined();
    expect(growth.components.schemas.LoyaltyCard?.required).toEqual([
      'card_id', 'stamps', 'stamps_required', 'rewards_available', 'reward_label', 'active',
    ]);
  });

  it('the owner configures the program within limits', () => {
    const operation = growth.paths['/loyalty/program']?.put;
    expect(operation?.['x-access']).toBe('admin:growth.manage');
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(['200', '400', '401', '403']);
    const required = growth.components.schemas.LoyaltyProgram?.properties?.['stamps_required'];
    expect([required?.minimum, required?.maximum]).toEqual([2, 50]);
  });

  it('the bar redeems a reward once', () => {
    const operation = growth.paths['/loyalty/cards/{id}/redeem']?.post;
    expect(operation?.['x-access']).toBe('admin:payments.comp');
    expect(Object.keys(operation?.responses ?? {})).toEqual(['200', '401', '403', '404', '409']);
    expect(growth.info.version).toBe('0.4.0');
  });

  it('loyalty.stamp_added counts stamps and rewards as numbers', () => {
    const data = { customer_id: 'u-1', card_id: 'c-1', stamps: 3, rewards_available: 1 };
    const envelope = { id: randomUUID(), type: 'loyalty.stamp_added', occurred_at: '2026-12-21T12:00:00.000Z', producer: 'growth', venue_id: 'v', data };
    expect(eventSchemas['loyalty.stamp_added'].parse(envelope).data).toEqual(data);
    expect(eventSchemas['loyalty.stamp_added'].safeParse({ ...envelope, data: { ...data, stamps: '3' } }).success).toBe(false);
  });
});
