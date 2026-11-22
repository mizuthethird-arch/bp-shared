import { RabbitMQContainer } from '@testcontainers/rabbitmq';
import { connect, type ConsumeMessage } from 'amqplib';

export const RABBIT_IMAGE = 'rabbitmq:4-management';
export const EXCHANGE = 'bp.events';

export interface ReceivedEvent {
  routingKey: string;
  body: unknown;
}

export interface TestQueue {
  next(timeoutMs?: number): Promise<ReceivedEvent>;
}

export interface RabbitHandle {
  url: string;
  createQueue(routingKey: string): Promise<TestQueue>;
  publish(routingKey: string, body: unknown): Promise<void>;
  stop(): Promise<void>;
}

/** Connects to RabbitMQ, declares bp.events and returns the helpers; stop() closes the connection and the container. */
async function rabbitHandle(url: string, stopContainer: () => Promise<void>): Promise<RabbitHandle> {
  const connection = await connect(url);
  const channel = await connection.createChannel();
  await channel.assertExchange(EXCHANGE, 'topic', { durable: true });

  return {
    url,
    async createQueue(routingKey) {
      const { queue } = await channel.assertQueue('', { exclusive: true });
      await channel.bindQueue(queue, EXCHANGE, routingKey);
      const received: ReceivedEvent[] = [];
      await channel.consume(queue, (raw) => {
        const message = raw as ConsumeMessage;
        received.push({ routingKey: message.fields.routingKey, body: JSON.parse(message.content.toString()) });
        channel.ack(message);
      });
      return {
        async next(timeoutMs = 5000) {
          const until = Date.now() + timeoutMs;
          while (Date.now() < until) {
            const first = received.shift();
            if (first !== undefined) return first;
            await new Promise((resolve) => setTimeout(resolve, 25));
          }
          throw new Error(`no message arrived on ${routingKey} within ${String(timeoutMs)} ms`);
        },
      };
    },
    async publish(routingKey, body) {
      channel.publish(EXCHANGE, routingKey, Buffer.from(JSON.stringify(body)));
      await channel.checkExchange(EXCHANGE);
    },
    async stop() {
      await connection.close();
      await stopContainer();
    },
  };
}

/**
 * Starts RabbitMQ 4 in a container, or reuses the one the global setup started (BP_TEST_RABBIT_URL),
 * and declares the topic exchange bp.events.
 */
export async function startRabbit(): Promise<RabbitHandle> {
  const sharedUrl = process.env['BP_TEST_RABBIT_URL'];
  if (sharedUrl !== undefined) return rabbitHandle(sharedUrl, () => Promise.resolve());
  const container = await new RabbitMQContainer(RABBIT_IMAGE).start();
  return rabbitHandle(container.getAmqpUrl(), async () => {
    await container.stop();
  });
}
