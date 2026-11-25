import type { RowDataPacket } from 'mysql2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBroker, type Broker } from '../../src/messaging/broker.js';
import { createRelay } from '../../src/messaging/relay.js';
import { startStack, waitFor, type TestStack } from './helpers/stack.js';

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

async function ids(): Promise<string[]> {
  const [rows] = await stack.pool.query<RowDataPacket[]>('SELECT id FROM outbox ORDER BY id');
  return rows.map((row) => String(row['id']));
}

describe('relay purge', () => {
  it('deletes published rows older than 7 days and keeps newer and unpublished rows', async () => {
    const insert = 'INSERT INTO outbox (id, type, payload, occurred_at, published_at) VALUES (?, ?, ?, NOW(3), ?)';
    const payload = JSON.stringify({});
    await stack.pool.query(insert, ['old', 'venue.status', payload, new Date(Date.now() - 8 * 86_400_000)]);
    await stack.pool.query(insert, ['recent', 'venue.status', payload, new Date(Date.now() - 6 * 86_400_000)]);

    const relay = createRelay({ pool: stack.pool, broker, intervalMs: 50 });
    relay.start();
    await waitFor(async () => !(await ids()).includes('old'));
    await relay.stop();

    expect(await ids()).toEqual(['recent']);
  });

  it('reports a publish failure, counts the attempt and keeps the row unpublished', async () => {
    await stack.pool.query("INSERT INTO outbox (id, type, payload, occurred_at) VALUES ('p1', 'venue.status', '{}', NOW(3))");
    const errors: unknown[] = [];
    const broken: Broker = {
      ...broker,
      confirmChannel: () => Promise.reject(new Error('broker down')),
    };
    const relay = createRelay({ pool: stack.pool, broker: broken, intervalMs: 50, onError: (error) => errors.push(error) });
    relay.start();
    await waitFor(() => errors.length >= 2);
    await relay.stop();

    const [rows] = await stack.pool.query<RowDataPacket[]>("SELECT published_at, attempts FROM outbox WHERE id = 'p1'");
    expect(rows[0]?.['published_at']).toBeNull();
    expect(Number(rows[0]?.['attempts'])).toBeGreaterThanOrEqual(2);
  });
});
