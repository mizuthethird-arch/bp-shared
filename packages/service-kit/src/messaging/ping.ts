import type { Broker } from './broker.js';

/** True when the broker accepts a channel. Used by /readyz. */
export async function pingBroker(broker: Broker): Promise<boolean> {
  try {
    const channel = await broker.channel();
    await channel.close();
    return true;
  } catch {
    return false;
  }
}
