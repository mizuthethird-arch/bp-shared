import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Operation = { responses: Record<string, { description?: string; $ref?: string }> };
type Spec = { paths: Record<string, Record<string, Operation>> };

const payments = loadYaml('openapi/payments.yaml') as unknown as Spec;
const post = payments.paths['/orders/{id}/payments']?.post;

describe('T130 POST /orders/{id}/payments overpay check', () => {
  it('says 422 is a payment above what is left to pay', () => {
    expect(post?.responses['422']?.description).toContain('above');
    expect(post?.responses['422']?.description).toContain('idempotency_key_reused');
  });

  it('says 404 is an unknown order', () => {
    expect(post?.responses['404']?.description ?? post?.responses['404']?.$ref).toBeDefined();
    expect(post?.responses['404']?.description).toContain('unknown order');
  });

  it('says 503 is an order total that could not be verified', () => {
    expect(post?.responses['503']?.description).toContain('order_total_unavailable');
  });
});
