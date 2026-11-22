import { fileURLToPath } from 'node:url';
import { MySqlContainer, type StartedMySqlContainer } from '@testcontainers/mysql';
import { RabbitMQContainer, type StartedRabbitMQContainer } from '@testcontainers/rabbitmq';
import { connect, type Channel, type ChannelModel } from 'amqplib';
import { createPool, type DbPool } from '../../../src/db.js';
import { runMigrations } from '../../../src/migrate.js';

export const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations', import.meta.url));

export interface TestStack {
  pool: DbPool;
  rabbitUrl: string;
  mysql: StartedMySqlContainer;
  rabbit: StartedRabbitMQContainer;
  stop(): Promise<void>;
}

/** Starts a real MySQL (with the outbox and inbox tables) and a real RabbitMQ for one test file. */
export async function startStack(): Promise<TestStack> {
  const mysql = await new MySqlContainer('mysql:8.4').start();
  const rabbit = await new RabbitMQContainer('rabbitmq:4-management').start();
  const pool = createPool({
    DB_HOST: mysql.getHost(),
    DB_PORT: mysql.getPort(),
    DB_USER: mysql.getUsername(),
    DB_PASSWORD: mysql.getUserPassword(),
    DB_NAME: mysql.getDatabase(),
    DB_CONNECTION_LIMIT: 4,
  });
  await runMigrations(pool, MIGRATIONS_DIR);
  return {
    pool,
    rabbitUrl: rabbit.getAmqpUrl(),
    mysql,
    rabbit,
    async stop() {
      await pool.end();
      await mysql.stop();
      await rabbit.stop();
    },
  };
}

export interface Listener {
  messages: { routingKey: string; messageId: string | undefined; body: unknown }[];
  close(): Promise<void>;
}

/** Binds a throw-away queue to bp.events for one routing key and records what arrives. */
export async function listen(url: string, routingKey: string): Promise<Listener> {
  const connection: ChannelModel = await connect(url);
  const channel: Channel = await connection.createChannel();
  await channel.assertExchange('bp.events', 'topic', { durable: true });
  const { queue } = await channel.assertQueue('', { exclusive: true });
  await channel.bindQueue(queue, 'bp.events', routingKey);
  const messages: Listener['messages'] = [];
  await channel.consume(
    queue,
    (raw) => {
      if (raw === null) return;
      const messageId = raw.properties.messageId as string | undefined;
      messages.push({ routingKey: raw.fields.routingKey, messageId, body: JSON.parse(raw.content.toString()) });
      channel.ack(raw);
    },
    { noAck: false },
  );
  return {
    messages,
    async close() {
      await connection.close();
    },
  };
}

/** Polls until the check passes or the time runs out. */
export async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs = 15_000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('condition not met in time');
}

export function venueStatusEnvelope(id: string, accepting = true) {
  return {
    id,
    type: 'venue.status' as const,
    occurred_at: new Date().toISOString(),
    producer: 'venue' as const,
    venue_id: 'bar-praza',
    data: { venue_id: 'bar-praza', accepting_orders: accepting, paused_until: null, reason: null },
  };
}

/** Publishes one envelope to bp.events the way the relay does (routing key = type, messageId = id). */
export async function publishEnvelope(url: string, envelope: { id: string; type: string }): Promise<void> {
  const connection = await connect(url);
  const channel = await connection.createConfirmChannel();
  await channel.assertExchange('bp.events', 'topic', { durable: true });
  channel.publish('bp.events', envelope.type, Buffer.from(JSON.stringify(envelope)), {
    persistent: true,
    messageId: envelope.id,
  });
  await channel.waitForConfirms();
  await connection.close();
}
