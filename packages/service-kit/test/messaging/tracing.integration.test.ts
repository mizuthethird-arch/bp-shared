import { trace } from '@opentelemetry/api';
import type { RowDataPacket } from 'mysql2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTransaction } from '../../src/db.js';
import { createBroker, type Broker } from '../../src/messaging/broker.js';
import { consume } from '../../src/messaging/consumer.js';
import { createOutbox } from '../../src/messaging/outbox.js';
import { createRelay } from '../../src/messaging/relay.js';
import { startTestTracing, type TestTracing } from '../helpers/tracing.js';
import { startStack, waitFor, type TestStack } from './helpers/stack.js';

let stack: TestStack;
let broker: Broker;
let tracing: TestTracing;

beforeAll(async () => {
  tracing = startTestTracing();
  stack = await startStack();
  broker = createBroker(stack.rabbitUrl, { declareExchanges: true });
}, 240_000);

afterAll(async () => {
  await broker.close();
  await stack.stop();
  await tracing.stop();
});

const status = { venue_id: 'bar-praza', accepting_orders: true, paused_until: null, reason: null };
const outbox = createOutbox({ producer: 'venue', venueId: 'bar-praza' });

async function enqueueInsideRequest(): Promise<void> {
  await trace.getTracer('test').startActiveSpan('request', async (request) => {
    await withTransaction(stack.pool, (tx) => outbox.enqueue(tx, 'venue.status', status));
    request.end();
  });
}

describe('trace across the outbox and RabbitMQ', () => {
  it('keeps one trace id from the request through the outbox, the relay and the consumer', async () => {
    const handled: string[] = [];
    const consumer = await consume({
      broker,
      pool: stack.pool,
      queue: 'tracing.events',
      bindings: ['venue.status'],
      handler: async (event) => {
        handled.push(event.id);
      },
    });
    const relay = createRelay({ pool: stack.pool, broker, intervalMs: 50 });

    await enqueueInsideRequest();
    relay.start();
    const byName = (name: string) => tracing.spans().find((span) => span.name === name);
    await waitFor(() => handled.length === 1 && byName('process venue.status') !== undefined);
    await relay.stop();
    await consumer.stop();

    const request = byName('request');
    const publish = byName('publish venue.status');
    const processed = byName('process venue.status');
    expect(request && publish && processed).toBeTruthy();
    expect(publish?.spanContext().traceId).toBe(request?.spanContext().traceId);
    expect(processed?.spanContext().traceId).toBe(request?.spanContext().traceId);
    expect(publish?.parentSpanContext?.spanId).toBe(request?.spanContext().spanId);
    expect(processed?.parentSpanContext?.spanId).toBe(publish?.spanContext().spanId);
  });

  it('stores the trace context beside the envelope', async () => {
    await stack.pool.query('DELETE FROM outbox');
    await enqueueInsideRequest();
    const [rows] = await stack.pool.query<RowDataPacket[]>('SELECT payload FROM outbox');
    expect(rows[0]?.['payload']).toMatchObject({
      traceparent: expect.stringMatching(/^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/),
    });
  });

  it('stores no trace context when no span is active', async () => {
    await stack.pool.query('DELETE FROM outbox');
    await withTransaction(stack.pool, (tx) => outbox.enqueue(tx, 'venue.status', status));
    const [rows] = await stack.pool.query<RowDataPacket[]>('SELECT payload FROM outbox');
    expect(rows[0]?.['payload']).not.toHaveProperty('traceparent');
  });
});
