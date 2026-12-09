import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';

const envelope = (type: string, producer: string, data: unknown) => ({
  id: randomUUID(),
  type,
  occurred_at: '2026-12-09T12:00:00.000Z',
  producer,
  venue_id: 'venue-1',
  data,
});

describe('order saga messages (T112)', () => {
  it('inventory.reserve_stock carries the order lines as variant and quantity', () => {
    const schema = eventSchemas['inventory.reserve_stock'];
    const data = { order_id: 'ord-1', lines: [{ variant_id: 'var-1', qty: 2 }] };
    expect(schema.parse(envelope('inventory.reserve_stock', 'ordering', data)).data).toEqual(data);
  });

  it.each([
    { order_id: 'ord-1', lines: 'var-1' },
    { order_id: 'ord-1', lines: [{ variant_id: 'var-1', qty: 1.5 }] },
    { order_id: 'ord-1', lines: [{ variant_id: 'var-1' }] },
    { order_id: 'ord-1', lines: [{ variant_id: 'var-1', qty: 1, price: 3 }] },
  ])('inventory.reserve_stock refuses bad lines %#', (data) => {
    expect(eventSchemas['inventory.reserve_stock'].safeParse(envelope('inventory.reserve_stock', 'ordering', data)).success).toBe(false);
  });

  it('inventory.release_stock names the order only', () => {
    const schema = eventSchemas['inventory.release_stock'];
    expect(schema.safeParse(envelope('inventory.release_stock', 'ordering', { order_id: 'ord-1' })).success).toBe(true);
    expect(schema.safeParse(envelope('inventory.release_stock', 'ordering', { order_id: 'ord-1', x: 1 })).success).toBe(false);
  });

  it('stock.reserved answers ok as a boolean and lists the missing variants', () => {
    const schema = eventSchemas['stock.reserved'];
    const refused = { order_id: 'ord-1', ok: false, missing: ['var-1'] };
    expect(schema.parse(envelope('stock.reserved', 'inventory', refused)).data).toEqual(refused);
    expect(schema.safeParse(envelope('stock.reserved', 'inventory', { order_id: 'ord-1', ok: 'true', missing: [] })).success).toBe(false);
  });

  it('only inventory may answer stock.reserved', () => {
    const data = { order_id: 'ord-1', ok: true, missing: [] };
    expect(eventSchemas['stock.reserved'].safeParse(envelope('stock.reserved', 'ordering', data)).success).toBe(false);
  });
});
