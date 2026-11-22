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

export interface BrokerOptions {
  /** Declare bp.events, bp.retry and bp.dlq on every channel. Default false: the exchanges come from rabbitmq/definitions.json and service users may not configure them. */
  declareExchanges?: boolean;
}

/**
 * Keeps one connection to RabbitMQ and opens channels on it. After a broker restart the next call
 * connects again. With declareExchanges every channel declares the durable exchanges bp.events (topic),
 * bp.retry and bp.dlq (direct), which tests need. Channel errors are ignored here because a closed
 * channel is noticed by the code that uses it.
 */
export function createBroker(url: string, options: BrokerOptions = {}): Broker {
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
    if (options.declareExchanges !== true) return channel;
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
