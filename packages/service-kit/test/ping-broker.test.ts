import { describe, expect, it, vi } from 'vitest';
import type { Broker } from '../src/messaging/broker.js';
import { pingBroker } from '../src/messaging/ping.js';

describe('pingBroker', () => {
  it('is true when a channel opens, and closes that channel', async () => {
    const close = vi.fn(() => Promise.resolve());
    const broker = { channel: () => Promise.resolve({ close }) } as unknown as Broker;
    expect(await pingBroker(broker)).toBe(true);
    expect(close).toHaveBeenCalled();
  });

  it('is false when the broker cannot be reached', async () => {
    const broker = { channel: () => Promise.reject(new Error('down')) } as unknown as Broker;
    expect(await pingBroker(broker)).toBe(false);
  });
});
