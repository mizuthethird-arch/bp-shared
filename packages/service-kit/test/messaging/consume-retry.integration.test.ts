import { randomUUID } from 'node:crypto';
import { connect } from 'amqplib';
import type { RowDataPacket } from 'mysql2';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { withTransaction } from '../../src/db.js';
import { createBroker, type Broker } from '../../src/messaging/broker.js';
import { consume, type Consumer } from '../../src/messaging/consumer.js';
import { createOutbox } from '../../src/messaging/outbox.js';
import { createRelay } from '../../src/messaging/relay.js';
import { publishEnvelope, startStack, venueStatusEnvelope, waitFor, type TestStack } from './helpers/stack.js';

let stack: TestStack;
let broker: Broker;
const consumers: Consumer[] = [];
const FAST = [100, 100, 100, 100];

beforeAll(async () => {
  stack = await startStack();
  broker = createBroker(stack.rabbitUrl, { declareExchanges: true });
}, 240_000);

afterEach(async () => {
  for (const consumer of consumers.splice(0)) await consumer.stop();
});

afterAll(async () => {
  await broker.close();
  await stack.stop();
});

async function inboxIds(): Promise<string[]> {
  const [rows] = await stack.pool.query<RowDataPacket[]>('SELECT message_id FROM inbox');
  return rows.map((row) => String(row['message_id']));
}

async function takeFromQueue(queue: string) {
  const connection = await connect(stack.rabbitUrl);
  const channel = await connection.createChannel();
  const message = await channel.get(queue, { noAck: true });
  await connection.close();
  return message === false ? undefined : message;
}

describe('retry and dead letter queue', () => {
  it('runs a poison message 5 times, then moves it to <queue>.dlq with the error in the headers', async () => {
    let calls = 0;
    consumers.push(
      await consume({
        broker,
        pool: stack.pool,
        queue: 'poison.events',
        bindings: ['venue.status'],
        retryDelaysMs: FAST,
        handler: () => {
          calls += 1;
          return Promise.reject(new Error('boom'));
        },
      }),
    );
    const id = randomUUID();
    await publishEnvelope(stack.rabbitUrl, venueStatusEnvelope(id));

    let dead: Awaited<ReturnType<typeof takeFromQueue>>;
    await waitFor(async () => {
      dead = await takeFromQueue('poison.events.dlq');
      return dead !== undefined;
    });

    expect(calls).toBe(5);
    expect(dead?.properties.headers?.['x-error']).toContain('boom');
    expect(dead?.properties.headers?.['x-attempt']).toBe(5);
    expect(dead?.properties.messageId).toBe(id);
    expect(JSON.parse(dead?.content.toString() ?? '{}')).toMatchObject({ id });
    expect(await inboxIds()).not.toContain(id);
  });

  it('delivers a message that fails twice and then succeeds, and keeps the DLQ empty', async () => {
    let calls = 0;
    consumers.push(
      await consume({
        broker,
        pool: stack.pool,
        queue: 'flaky.events',
        bindings: ['venue.status'],
        retryDelaysMs: FAST,
        handler: () => {
          calls += 1;
          return calls < 3 ? Promise.reject(new Error('not yet')) : Promise.resolve();
        },
      }),
    );
    const id = randomUUID();
    await publishEnvelope(stack.rabbitUrl, venueStatusEnvelope(id));
    await waitFor(async () => (await inboxIds()).includes(id));

    expect(calls).toBe(3);
    expect(await takeFromQueue('flaky.events.dlq')).toBeUndefined();
  });

  it('declares the retry queues with TTLs of 1 s, 10 s, 60 s and 5 min by default', async () => {
    consumers.push(
      await consume({
        broker,
        pool: stack.pool,
        queue: 'defaults.events',
        bindings: ['venue.status'],
        handler: () => Promise.resolve(),
      }),
    );
    const connection = await connect(stack.rabbitUrl);
    const channel = await connection.createChannel();
    for (const [name, ttl] of [['1s', 1000], ['10s', 10_000], ['60s', 60_000], ['5m', 300_000]] as const) {
      await expect(
        channel.assertQueue(`defaults.events.retry.${name}`, {
          durable: true,
          arguments: { 'x-message-ttl': ttl, 'x-dead-letter-exchange': 'bp.retry','x-dead-letter-routing-key': 'defaults.events' },
        }),
      ).resolves.toBeDefined();
    }
    await connection.close();
  });
});

describe('broker restart in the middle of a batch', () => {
  it('loses nothing and runs each handler once', async () => {
    const handled = new Map<string, number>();
    consumers.push(
      await consume({
        broker,
        pool: stack.pool,
        queue: 'restart.events',
        bindings: ['venue.status'],
        retryDelaysMs: FAST,
        handler: (event) => {
          handled.set(event.id, (handled.get(event.id) ?? 0) + 1);
          return Promise.resolve();
        },
      }),
    );
    const outbox = createOutbox({ producer: 'venue', venueId: 'bar-praza' });
    const ids: string[] = [];
    for (let i = 0; i < 40; i += 1) {
      const data = { venue_id: 'bar-praza', accepting_orders: i % 2 === 0, paused_until: null, reason: null };
      ids.push(await withTransaction(stack.pool, (tx) => outbox.enqueue(tx, 'venue.status', data)));
    }
    const relay = createRelay({ pool: stack.pool, broker, intervalMs: 20, batchSize: 5 });
    relay.start();

    await waitFor(() => handled.size >= 5);
    await stack.rabbit.exec(['rabbitmqctl', 'stop_app']);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await stack.rabbit.exec(['rabbitmqctl', 'start_app']);

    await waitFor(() => handled.size === 40, 90_000);
    await relay.stop();

    expect([...handled.keys()].sort()).toEqual([...ids].sort());
    expect([...handled.values()].every((count) => count === 1)).toBe(true);
  });
});
