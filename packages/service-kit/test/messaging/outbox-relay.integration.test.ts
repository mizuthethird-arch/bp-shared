import type { RowDataPacket } from 'mysql2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTransaction } from '../../src/db.js';
import { createBroker, type Broker } from '../../src/messaging/broker.js';
import { createOutbox } from '../../src/messaging/outbox.js';
import { createRelay } from '../../src/messaging/relay.js';
import { listen, startStack, waitFor, type TestStack } from './helpers/stack.js';

let stack: TestStack;
let broker: Broker;

beforeAll(async () => {
  stack = await startStack();
  broker = createBroker(stack.rabbitUrl, { declareExchanges: true });
}, 240_000);

afterAll(async () => {
  await broker.close();
  await stack.stop();
});

const status = { venue_id: 'bar-praza', accepting_orders: false, paused_until: null, reason: 'kitchen closed' };

describe('outbox and relay', () => {
  it('publishes a row enqueued while the relay was stopped, exactly once, with routing key venue.status', async () => {
    const outbox = createOutbox({ producer: 'venue', venueId: 'bar-praza' });
    const listener = await listen(stack.rabbitUrl, 'venue.status');
    const relay = createRelay({ pool: stack.pool, broker, intervalMs: 50 });

    await withTransaction(stack.pool, (tx) => outbox.enqueue(tx, 'venue.status', status));

    const [before] = await stack.pool.query<RowDataPacket[]>('SELECT published_at FROM outbox');
    expect(before).toHaveLength(1);
    expect(before[0]?.['published_at']).toBeNull();

    relay.start();
    await waitFor(() => listener.messages.length >= 1);
    await new Promise((resolve) => setTimeout(resolve, 500));
    await relay.stop();

    expect(listener.messages).toHaveLength(1);
    const message = listener.messages[0];
    expect(message?.routingKey).toBe('venue.status');
    expect(message?.body).toMatchObject({ type: 'venue.status', producer: 'venue', venue_id: 'bar-praza', data: status });
    expect(message?.messageId).toBe((message?.body as { id: string }).id);

    const [after] = await stack.pool.query<RowDataPacket[]>('SELECT published_at FROM outbox');
    expect(after[0]?.['published_at']).not.toBeNull();
    await listener.close();
  });
});
