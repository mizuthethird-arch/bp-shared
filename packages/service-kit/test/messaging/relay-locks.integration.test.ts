import type { ConfirmChannel } from 'amqplib';
import type { RowDataPacket } from 'mysql2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Broker } from '../../src/messaging/broker.js';
import { createRelay } from '../../src/messaging/relay.js';
import { startStack, waitFor, type TestStack } from './helpers/stack.js';

let stack: TestStack;

beforeAll(async () => {
  stack = await startStack();
}, 240_000);

afterAll(async () => {
  await stack.stop();
});

async function insertRow(id: string): Promise<void> {
  await stack.pool.query(
    "INSERT INTO outbox (id, type, payload, occurred_at) VALUES (?, 'venue.status', '{}', NOW(3))",
    [id],
  );
}

async function publishedIds(): Promise<string[]> {
  const [rows] = await stack.pool.query<RowDataPacket[]>(
    'SELECT id FROM outbox WHERE published_at IS NOT NULL ORDER BY id',
  );
  return rows.map((row) => String(row['id']));
}

function stubBroker(waitForConfirms: () => Promise<void>): Broker {
  const channel = {
    publish: () => true,
    waitForConfirms,
    close: async () => undefined,
  } as unknown as ConfirmChannel;
  return {
    channel: async () => channel,
    confirmChannel: async () => channel,
    close: async () => undefined,
  };
}

describe('relay locks', () => {
  it('lets a service insert an outbox row while a batch is being published', async () => {
    await insertRow('first');
    const errors: unknown[] = [];
    let insert: Promise<boolean> | undefined;
    let insertedInTime: boolean | undefined;

    const broker = stubBroker(async () => {
      if (insert !== undefined) return;
      insert = insertRow('second').then(
        () => true,
        (error: unknown) => {
          errors.push(error);
          return false;
        },
      );
      const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2_000));
      insertedInTime = await Promise.race([insert, timeout]);
    });

    const relay = createRelay({ pool: stack.pool, broker, intervalMs: 50, onError: (error) => errors.push(error) });
    relay.start();
    try {
      await waitFor(() => insertedInTime !== undefined);
      expect(insertedInTime).toBe(true);
      await waitFor(async () => (await publishedIds()).length === 2);
    } finally {
      await relay.stop();
      await insert;
    }

    expect(errors).toEqual([]);
    expect(await publishedIds()).toEqual(['first', 'second']);
  });
});
