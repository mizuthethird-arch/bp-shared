import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';

const depleted = (data: unknown) => ({
  id: randomUUID(),
  type: 'stock.depleted',
  occurred_at: '2026-12-14T12:00:00.000Z',
  producer: 'inventory',
  venue_id: 'venue-1',
  data,
});

describe('stock.depleted (T146)', () => {
  it('lists the variants that can no longer be made', () => {
    const data = { stock_item_id: 'item-1', variant_ids: ['var-1', 'var-2'] };
    expect(eventSchemas['stock.depleted'].parse(depleted(data)).data).toEqual(data);
  });

  it.each([
    { stock_item_id: 'item-1', variant_ids: 'var-1' },
    { stock_item_id: 'item-1', variant_ids: [1] },
    { stock_item_id: 'item-1' },
    { stock_item_id: 'item-1', variant_ids: [], extra: true },
  ])('refuses bad data %#', (data) => {
    expect(eventSchemas['stock.depleted'].safeParse(depleted(data)).success).toBe(false);
  });
});
