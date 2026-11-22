import { connect, type Channel, type ChannelModel, type ConfirmChannel } from 'amqplib';

export const EXCHANGE = 'bp.events';
export const RETRY_EXCHANGE = 'bp.retry';
export const DLQ_EXCHANGE = 'bp.dlq';

function ignore(): void {}

export interface Broker {
  channel(): Promise<Channel>;
  confirmChannel(): Promise<ConfirmChannel>;
  close(): Promise<void>;
}

/**
 * Keeps one connection to RabbitMQ and opens channels on it. After a broker restart the next call
 * connects again. Every channel finds the durable exchanges bp.events (topic), bp.retry and bp.dlq (direct) declared; channel errors are
 * ignored here because a closed channel is noticed by the code that uses it.
 */
export function createBroker(url: string): Broker {
  let connecting: Promise<ChannelModel> | undefined;

  function connection(): Promise<ChannelModel> {
    connecting ??= connect(url).then(
      (opened) => {
        opened.on('error', ignore);
        opened.on('close', () => {
          connecting = undefined;
        });
        return opened;
      },
      (error: unknown) => {
        connecting = undefined;
        throw error;
      },
    );
    return connecting;
  }

  async function declare<T extends Channel>(channel: T): Promise<T> {
    channel.on('error', ignore);
    await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
    await channel.assertExchange(RETRY_EXCHANGE, 'direct', { durable: true });
    await channel.assertExchange(DLQ_EXCHANGE, 'direct', { durable: true });
    return channel;
  }

  return {
    async channel() {
      return declare(await (await connection()).createChannel());
    },
    async confirmChannel() {
      return declare(await (await connection()).createConfirmChannel());
    },
    async close() {
      const opened = connecting;
      connecting = undefined;
      if (opened !== undefined) await (await opened).close();
    },
  };
}
