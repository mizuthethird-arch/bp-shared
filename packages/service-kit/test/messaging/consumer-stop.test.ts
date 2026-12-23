import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { consume, type ConsumerSettings } from '../../src/messaging/consumer.js';

type Deliver = (raw: object | null) => void;

/** A channel that, like the real one, refuses to acknowledge once it is closed. */
function fakeChannel() {
  const calls: string[] = [];
  let deliver: Deliver = () => undefined;
  let closed = false;
  const channel = Object.assign(new EventEmitter(), {
    assertQueue: vi.fn(async () => undefined),
    bindQueue: vi.fn(async () => undefined),
    prefetch: vi.fn(async () => undefined),
    consume: vi.fn(async (_queue: string, onMessage: Deliver) => {
      deliver = onMessage;
      return { consumerTag: 'tag-1' };
    }),
    cancel: vi.fn(async (tag: string) => void calls.push(`cancel ${tag}`)),
    ack: vi.fn(() => {
      if (closed) throw new Error('Channel closed');
      calls.push('ack');
    }),
    close: vi.fn(async () => {
      closed = true;
      calls.push('close');
      channel.emit('close');
    }),
  });
  return { channel, calls, deliver: (raw: object | null) => deliver(raw) };
}

const connection = {
  beginTransaction: async () => undefined,
  query: async () => [{ affectedRows: 1 }],
  commit: async () => undefined,
  rollback: async () => undefined,
  release: () => undefined,
};

function message() {
  const event = {
    id: randomUUID(),
    type: 'recipe.updated',
    producer: 'inventory',
    occurred_at: new Date().toISOString(),
    venue_id: randomUUID(),
    data: { product_id: randomUUID() },
  };
  return {
    content: Buffer.from(JSON.stringify(event)),
    fields: { routingKey: event.type },
    properties: { messageId: event.id, headers: {} },
  };
}

async function start(handler: ConsumerSettings['handler']) {
  const fake = fakeChannel();
  const consumer = await consume({
    broker: { confirmChannel: async () => fake.channel },
    pool: { getConnection: async () => connection },
    queue: 'test.events',
    bindings: ['recipe.updated'],
    handler,
  } as unknown as ConsumerSettings);
  return { ...fake, consumer };
}

describe('stopping a consumer', () => {
  it('takes no new messages and acknowledges the one in progress before it closes', async () => {
    let finish = () => {};
    const handler = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { consumer, calls, deliver } = await start(handler);
    deliver(message());
    await vi.waitFor(() => expect(handler).toHaveBeenCalled());
    const stopping = consumer.stop();
    await vi.waitFor(() => expect(calls).toEqual(['cancel tag-1']));
    finish();
    await stopping;
    expect(calls).toEqual(['cancel tag-1', 'ack', 'close']);
  });

  it('closes at once when nothing is in progress', async () => {
    const { consumer, calls, deliver } = await start(async () => undefined);
    deliver(null);
    await consumer.stop();
    expect(calls).toEqual(['cancel tag-1', 'close']);
  });

  it('still closes when the broker no longer knows the consumer', async () => {
    const { channel, consumer, calls } = await start(async () => undefined);
    channel.cancel.mockRejectedValueOnce(new Error('gone'));
    await consumer.stop();
    expect(calls).toEqual(['close']);
  });
});
