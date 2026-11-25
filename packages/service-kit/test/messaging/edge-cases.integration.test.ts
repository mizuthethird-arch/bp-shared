import { randomUUID } from 'node:crypto';
import { connect, type ConfirmChannel } from 'amqplib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DbPool } from '../../src/db.js';
import { createBroker, type Broker } from '../../src/messaging/broker.js';
import { consume } from '../../src/messaging/consumer.js';
import { createRelay } from '../../src/messaging/relay.js';
import { publishEnvelope, startStack, venueStatusEnvelope, waitFor, type TestStack } from './helpers/stack.js';

let stack: TestStack;
let broker: Broker;
const FAST = [50, 50];

beforeAll(async () => {
  stack = await startStack();
  broker = createBroker(stack.rabbitUrl, { declareExchanges: true });
}, 240_000);

afterAll(async () => {
  await broker.close();
  await stack.stop();
});

async function takeFromQueue(queue: string) {
  const connection = await connect(stack.rabbitUrl);
  const channel = await connection.createChannel();
  const message = await channel.get(queue, { noAck: true });
  await connection.close();
  return message === false ? undefined : message;
}

async function publishRaw(routingKey: string, content: string, properties = {}): Promise<void> {
  const connection = await connect(stack.rabbitUrl);
  const channel = await connection.createConfirmChannel();
  channel.publish('bp.events', routingKey, Buffer.from(content), properties);
  await channel.waitForConfirms();
  await connection.close();
}

describe('broker', () => {
  it('reports a connection failure, can be retried and closes safely when nothing is open', async () => {
    const unreachable = createBroker('amqp://127.0.0.1:1');
    await expect(unreachable.channel()).rejects.toBeDefined();
    await expect(unreachable.confirmChannel()).rejects.toBeDefined();
    await unreachable.close();
    await unreachable.close();
  });

  it('uses the exchanges that already exist when it is not asked to declare them', async () => {
    await broker.channel();
    const plain = createBroker(stack.rabbitUrl);
    const channel = await plain.confirmChannel();
    await expect(channel.checkExchange('bp.events')).resolves.toBeDefined();
    await plain.close();
  });

  it('ignores a channel error instead of crashing', async () => {
    const channel = await broker.channel();
    await expect(channel.checkQueue('no-such-queue')).rejects.toBeDefined();
  });
});

describe('consume edge cases', () => {
  it('sends a message without id, one that is not JSON and an unknown event to the DLQ, and reports each error', async () => {
    const errors: unknown[] = [];
    const consumer = await consume({
      broker,
      pool: stack.pool,
      queue: 'edge.events',
      bindings: ['venue.status', 'unknown.thing'],
      retryDelaysMs: FAST,
      onError: (error) => errors.push(error),
      handler: () => Promise.resolve(),
    });
    await publishRaw('venue.status', JSON.stringify(venueStatusEnvelope(randomUUID())));
    await publishRaw('venue.status', 'not json', { messageId: randomUUID() });
    await publishRaw('unknown.thing', JSON.stringify({ type: 'unknown.thing' }), { messageId: randomUUID() });

    const dead: unknown[] = [];
    await waitFor(async () => {
      const message = await takeFromQueue('edge.events.dlq');
      if (message !== undefined) dead.push(message);
      return dead.length === 3;
    });
    await consumer.stop();

    expect(errors.length).toBeGreaterThanOrEqual(9);
  });

  it('turns a rejection that is not an Error into the x-error header', async () => {
    const consumer = await consume({
      broker,
      pool: stack.pool,
      queue: 'plain.events',
      bindings: ['venue.status'],
      retryDelaysMs: [50],
      handler: () => Promise.reject('plain text failure' as unknown as Error),
    });
    await publishEnvelope(stack.rabbitUrl, venueStatusEnvelope(randomUUID()));
    let dead: Awaited<ReturnType<typeof takeFromQueue>>;
    await waitFor(async () => {
      dead = await takeFromQueue('plain.events.dlq');
      return dead !== undefined;
    });
    await consumer.stop();
    expect(dead?.properties.headers?.['x-error']).toBe('plain text failure');
  });

  it('retries the subscription after a failure and can be stopped while it subscribes', async () => {
    const errors: unknown[] = [];
    const channels: ConfirmChannel[] = [];
    let calls = 0;
    const flaky: Broker = {
      ...broker,
      async confirmChannel() {
        calls += 1;
        if (calls === 1) throw new Error('broker not ready');
        if (calls === 3) await new Promise((resolve) => setTimeout(resolve, 1500));
        const channel = await broker.confirmChannel();
        channels.push(channel);
        return channel;
      },
    };
    const consumer = await consume({
      broker: flaky,
      pool: stack.pool,
      queue: 'flaky-sub.events',
      bindings: ['venue.status'],
      onError: (error) => errors.push(error),
      handler: () => Promise.resolve(),
    });
    expect(errors).toHaveLength(1);

    await channels[0]?.close();
    await waitFor(() => calls === 3);
    await consumer.stop();
    expect(channels).toHaveLength(2);
  });
});

describe('relay edge cases', () => {
  const failingPool = {
    getConnection: () =>
      Promise.resolve({
        beginTransaction: () => Promise.resolve(),
        query: () => Promise.reject(new Error('db down')),
        rollback: () => Promise.resolve(),
        release: () => undefined,
      }),
    query: () => Promise.resolve([[]]),
  } as unknown as DbPool;

  it('keeps polling when the database fails, with or without an error callback', async () => {
    const errors: unknown[] = [];
    const reporting = createRelay({ pool: failingPool, broker, intervalMs: 20, onError: (error) => errors.push(error) });
    reporting.start();
    reporting.start();
    await waitFor(() => errors.length >= 2);
    await reporting.stop();

    const quiet = createRelay({ pool: failingPool, broker, intervalMs: 20 });
    quiet.start();
    await new Promise((resolve) => setTimeout(resolve, 150));
    await quiet.stop();
    expect(errors.length).toBeGreaterThanOrEqual(2);
  });
});
