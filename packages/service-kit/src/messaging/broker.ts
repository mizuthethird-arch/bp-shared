import { connect, type Channel, type ChannelModel, type ConfirmChannel } from 'amqplib';

export const EXCHANGE = 'bp.events';

export interface Broker {
  channel(): Promise<Channel>;
  confirmChannel(): Promise<ConfirmChannel>;
  close(): Promise<void>;
}

/**
 * Keeps one connection to RabbitMQ and opens channels on it. After a broker restart the next call
 * connects again. Every channel finds the durable topic exchange bp.events declared.
 */
export function createBroker(url: string): Broker {
  let connecting: Promise<ChannelModel> | undefined;

  function connection(): Promise<ChannelModel> {
    connecting ??= connect(url).then(
      (opened) => {
        opened.on('error', () => undefined);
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

  return {
    async channel() {
      const channel = await (await connection()).createChannel();
      await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
      return channel;
    },
    async confirmChannel() {
      const channel = await (await connection()).createConfirmChannel();
      await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
      return channel;
    },
    async close() {
      const opened = connecting;
      connecting = undefined;
      if (opened !== undefined) await (await opened).close();
    },
  };
}
