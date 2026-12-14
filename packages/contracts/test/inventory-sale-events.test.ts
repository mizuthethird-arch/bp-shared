import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';
import { loadYaml } from './specs.js';

const restored = (data: unknown, producer = 'inventory') => ({
  id: randomUUID(),
  type: 'stock.restored',
  occurred_at: '2026-12-14T12:00:00.000Z',
  producer,
  venue_id: 'venue-1',
  data,
});

describe('stock.restored (T146)', () => {
  it('lists the variants that can be made again', () => {
    const data = { stock_item_id: 'item-1', variant_ids: ['var-1'] };
    expect(eventSchemas['stock.restored'].parse(restored(data)).data).toEqual(data);
  });

  it.each([
    { stock_item_id: 'item-1', variant_ids: 'var-1' },
    { stock_item_id: 'item-1' },
    { stock_item_id: 'item-1', variant_ids: [], extra: 1 },
  ])('refuses bad data %#', (data) => {
    expect(eventSchemas['stock.restored'].safeParse(restored(data)).success).toBe(false);
  });

  it('only inventory publishes it', () => {
    const data = { stock_item_id: 'item-1', variant_ids: [] };
    expect(eventSchemas['stock.restored'].safeParse(restored(data, 'ordering')).success).toBe(false);
  });
});

describe('movement kinds of a sale (T146)', () => {
  it('lists sale and return next to in, waste and count', () => {
    const spec = loadYaml('openapi/inventory.yaml') as { components: { schemas: Record<string, { enum: string[] }> } };
    expect(spec.components.schemas['StockMovementKind']?.enum).toEqual(['in', 'waste', 'count', 'sale', 'return']);
  });
});
