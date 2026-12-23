import { EventEmitter } from 'node:events';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DbPool } from '../../src/db.js';
import type { Broker } from '../../src/messaging/broker.js';
import { consume } from '../../src/messaging/consumer.js';

const raw = { content: Buffer.from('{}'), fields: { routingKey: 'order.created' }, properties: { headers: {} } };
const unhandled = vi.fn();

/** A channel that keeps its consumer and tells when it closes, like the ones of amqplib. */
function fakeChannel() {
  const channel = Object.assign(new EventEmitter(), {
    deliver: (_raw: unknown): void => undefined,
    assertQueue: vi.fn().mockResolvedValue({}),
    bindQueue: vi.fn().mockResolvedValue({}),
    prefetch: vi.fn().mockResolvedValue({}),
    consume: vi.fn((_queue: string, onMessage: (raw: unknown) => void) => {
      channel.deliver = onMessage;
      return Promise.resolve({ consumerTag: 'tag' });
    }),
    cancel: vi.fn().mockResolvedValue({}),
    close: vi.fn(() => {
      channel.emit('close');
      return Promise.resolve();
    }),
  });
  return channel;
}

beforeEach(() => {
  unhandled.mockClear();
  process.on('unhandledRejection', unhandled);
});
afterEach(() => {
  process.off('unhandledRejection', unhandled);
});

it('reports a message it cannot settle and subscribes again, so the broker delivers it once more', async () => {
  const channels = [fakeChannel(), fakeChannel()];
  let opened = 0;
  const confirmChannel = vi.fn(() => Promise.resolve(channels[opened++] as unknown as ConfirmChannel));
  const onError = vi.fn();
  const lost = new Error('database is gone');
  const consumer = await consume({
    broker: { confirmChannel } as unknown as Broker,
    pool: { getConnection: () => Promise.reject(lost) } as unknown as DbPool,
    queue: 'test.events',
    bindings: ['order.created'],
    handler: vi.fn(),
    onError,
  });

  channels[0]?.deliver(raw as unknown as ConsumeMessage);
  await vi.waitFor(() => expect(confirmChannel).toHaveBeenCalledTimes(2), 5000);

  expect(onError).toHaveBeenCalledWith(lost);
  expect(channels[0]?.close).toHaveBeenCalledOnce();
  expect(unhandled).not.toHaveBeenCalled();
  await consumer.stop();
});
