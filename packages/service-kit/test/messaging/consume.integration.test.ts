import { randomUUID } from 'node:crypto';
import { connect } from 'amqplib';
import type { RowDataPacket } from 'mysql2';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createBroker, type Broker } from '../../src/messaging/broker.js';
import { consume, type Consumer } from '../../src/messaging/consumer.js';
import { publishEnvelope, startStack, venueStatusEnvelope, waitFor, type TestStack } from './helpers/stack.js';

let stack: TestStack;
let broker: Broker;
const consumers: Consumer[] = [];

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

async function queueMessages(queue: string): Promise<number> {
  const connection = await connect(stack.rabbitUrl);
  const channel = await connection.createChannel();
  const { messageCount } = await channel.checkQueue(queue);
  await connection.close();
  return messageCount;
}

describe('consume', () => {
  it('declares a quorum queue, delivers the envelope and stores the message id in the handler transaction', async () => {
    const received: string[] = [];
    consumers.push(
      await consume({
        broker,
        pool: stack.pool,
        queue: 'orders.events',
        bindings: ['venue.*'],
        handler: async (event, tx) => {
          received.push(event.id);
          await tx.query('SELECT 1');
        },
      }),
    );
    const id = randomUUID();
    await publishEnvelope(stack.rabbitUrl, venueStatusEnvelope(id));
    await waitFor(() => received.length === 1);
    await waitFor(async () => (await inboxIds()).includes(id));

    const connection = await connect(stack.rabbitUrl);
    const channel = await connection.createChannel();
    await expect(
      channel.assertQueue('orders.events', { durable: true, arguments: { 'x-queue-type': 'quorum' } }),
    ).resolves.toBeDefined();
    await connection.close();
  });

  it('acks a duplicate message id without running the handler again', async () => {
    const seen: string[] = [];
    consumers.push(
      await consume({
        broker,
        pool: stack.pool,
        queue: 'dedupe.events',
        bindings: ['venue.status'],
        handler: (event) => {
          seen.push(event.id);
          return Promise.resolve();
        },
      }),
    );
    const id = randomUUID();
    await publishEnvelope(stack.rabbitUrl, venueStatusEnvelope(id));
    await publishEnvelope(stack.rabbitUrl, venueStatusEnvelope(id));
    const other = randomUUID();
    await publishEnvelope(stack.rabbitUrl, venueStatusEnvelope(other));
    await waitFor(() => seen.includes(other));

    expect(seen.filter((seenId) => seenId === id)).toHaveLength(1);
    await waitFor(async () => (await queueMessages('dedupe.events')) === 0);
  });

  it('rolls back the inbox row when the handler fails', async () => {
    const id = randomUUID();
    let calls = 0;
    consumers.push(
      await consume({
        broker,
        pool: stack.pool,
        queue: 'failing.events',
        bindings: ['venue.status'],
        handler: () => {
          calls += 1;
          return Promise.reject(new Error('handler failed'));
        },
      }),
    );
    await publishEnvelope(stack.rabbitUrl, venueStatusEnvelope(id));
    await waitFor(() => calls >= 1);
    expect(await inboxIds()).not.toContain(id);
  });
});
