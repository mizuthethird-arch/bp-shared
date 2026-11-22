import { eventSchemas } from '@barpraza/contracts';
import type { Channel, ConsumeMessage } from 'amqplib';
import type { PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { z } from 'zod';
import type { DbPool } from '../db.js';
import { EXCHANGE, type Broker } from './broker.js';

type EventName = keyof typeof eventSchemas;
export type EventEnvelope = z.infer<(typeof eventSchemas)[EventName]>;

export interface ConsumerSettings {
  broker: Broker;
  pool: DbPool;
  /** Queue name, "<service>.events". It is a quorum queue. */
  queue: string;
  /** Routing key patterns bound to bp.events, for example "order.*". */
  bindings: string[];
  /** Runs inside the same transaction that stores the message id in the inbox. */
  handler: (event: EventEnvelope, tx: PoolConnection) => Promise<void>;
  onError?: (error: unknown) => void;
}

export interface Consumer {
  stop(): Promise<void>;
}

const eventNames = Object.keys(eventSchemas) as [EventName, ...EventName[]];
const typeOnly = z.looseObject({ type: z.enum(eventNames) });

function parseEnvelope(content: Buffer): EventEnvelope {
  const body: unknown = JSON.parse(content.toString());
  const { type } = typeOnly.parse(body);
  return eventSchemas[type].parse(body);
}

/**
 * Runs the handler for one message. The inbox row and the handler's work share one transaction, so a
 * failure leaves no inbox row. A message id already in the inbox is a duplicate: it is acked and the
 * handler does not run.
 */
async function handleMessage(settings: ConsumerSettings, channel: Channel, raw: ConsumeMessage): Promise<void> {
  const conn = await settings.pool.getConnection();
  try {
    const messageId = z.string().min(1).parse(raw.properties.messageId);
    const event = parseEnvelope(raw.content);
    await conn.beginTransaction();
    const [inserted] = await conn.query<ResultSetHeader>('INSERT IGNORE INTO inbox (message_id) VALUES (?)', [messageId]);
    if (inserted.affectedRows === 0) {
      await conn.rollback();
    } else {
      await settings.handler(event, conn);
      await conn.commit();
    }
    channel.ack(raw);
  } catch (error) {
    await conn.rollback().catch(() => undefined);
    settings.onError?.(error);
    channel.nack(raw, false, false);
  } finally {
    conn.release();
  }
}

/**
 * Declares the service's quorum queue, binds it to bp.events and runs the handler for every message
 * with inbox dedupe. After a broker restart it subscribes again. Resolves once the first subscription is ready.
 */
export async function consume(settings: ConsumerSettings): Promise<Consumer> {
  let stopped = false;
  let current: Channel | undefined;

  async function subscribe(): Promise<Channel> {
    const channel = await settings.broker.channel();
    await channel.assertQueue(settings.queue, { durable: true, arguments: { 'x-queue-type': 'quorum' } });
    for (const pattern of settings.bindings) await channel.bindQueue(settings.queue, EXCHANGE, pattern);
    await channel.prefetch(10);
    await channel.consume(settings.queue, (raw) => {
      if (raw !== null) void handleMessage(settings, channel, raw);
    });
    return channel;
  }

  async function keepSubscribed(onReady: () => void): Promise<void> {
    while (!stopped) {
      try {
        const channel = await subscribe();
        current = channel;
        onReady();
        await new Promise<void>((resolve) => {
          channel.once('close', resolve);
        });
      } catch (error) {
        settings.onError?.(error);
      }
      if (!stopped) await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  let loop: Promise<void> = Promise.resolve();
  await new Promise<void>((ready) => {
    loop = keepSubscribed(ready);
  });

  return {
    async stop() {
      stopped = true;
      await current?.close().catch(() => undefined);
      await loop;
    },
  };
}
