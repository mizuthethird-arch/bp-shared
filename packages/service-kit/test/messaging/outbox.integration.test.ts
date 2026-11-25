import type { RowDataPacket } from 'mysql2';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withTransaction } from '../../src/db.js';
import { createOutbox } from '../../src/messaging/outbox.js';
import { startStack, type TestStack } from './helpers/stack.js';

let stack: TestStack;

beforeAll(async () => {
  stack = await startStack();
}, 240_000);

afterAll(async () => {
  await stack.stop();
});

beforeEach(async () => {
  await stack.pool.query('DELETE FROM outbox');
});

const status = { venue_id: 'bar-praza', accepting_orders: true, paused_until: null, reason: null };

async function rows(): Promise<RowDataPacket[]> {
  const [result] = await stack.pool.query<RowDataPacket[]>('SELECT * FROM outbox');
  return result;
}

describe('createOutbox().enqueue', () => {
  const outbox = createOutbox({ producer: 'venue', venueId: 'bar-praza' });

  it('writes the envelope as an unpublished row and returns its id', async () => {
    const id = await withTransaction(stack.pool, (tx) => outbox.enqueue(tx, 'venue.status', status));
    const [row] = await rows();
    expect(row?.['id']).toBe(id);
    expect(row?.['type']).toBe('venue.status');
    expect(row?.['published_at']).toBeNull();
    expect(row?.['attempts']).toBe(0);
    expect(row?.['payload']).toMatchObject({
      id,
      type: 'venue.status',
      producer: 'venue',
      venue_id: 'bar-praza',
      data: status,
    });
  });

  it('writes nothing when the transaction rolls back', async () => {
    await expect(
      withTransaction(stack.pool, async (tx) => {
        await outbox.enqueue(tx, 'venue.status', status);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await rows()).toHaveLength(0);
  });

  it('rejects data that does not match the contract and writes nothing', async () => {
    const bad = { venue_id: 'bar-praza', accepting_orders: 'yes' } as unknown as typeof status;
    await expect(withTransaction(stack.pool, (tx) => outbox.enqueue(tx, 'venue.status', bad))).rejects.toThrow();
    expect(await rows()).toHaveLength(0);
  });

  it('rejects an event that another service produces', async () => {
    const wrong = createOutbox({ producer: 'ordering', venueId: 'bar-praza' });
    await expect(withTransaction(stack.pool, (tx) => wrong.enqueue(tx, 'venue.status', status))).rejects.toThrow();
    expect(await rows()).toHaveLength(0);
  });
});
