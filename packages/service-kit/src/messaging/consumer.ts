import { context, SpanKind, SpanStatusCode, trace, type Span } from '@opentelemetry/api';
import { eventSchemas } from '@barpraza/contracts';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import type { PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { z } from 'zod';
import type { DbPool } from '../db.js';
import { DLQ_EXCHANGE, EXCHANGE, RETRY_EXCHANGE, type Broker } from './broker.js';
import { contextFrom, tracer } from './tracing.js';

const RETRY_STEPS = [
  { name: '1s', ms: 1000 },
  { name: '10s', ms: 10_000 },
  { name: '60s', ms: 60_000 },
  { name: '5m', ms: 300_000 },
];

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
  /** Wait before each retry. Default 1 s, 10 s, 60 s and 5 min; the message goes to the DLQ after one more failure. */
  retryDelaysMs?: number[];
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

function errorText(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 500);
}

/**
 * After a failure, republishes the message to the next retry queue (<queue>.retry.1s, 10s, 60s, 5m) and
 * acks the original once the broker confirmed. After the last retry it goes to <queue>.dlq instead.
 * The headers x-attempt and x-error say how many tries ran and why the last one failed.
 */
async function sendToRetryOrDlq(
  settings: ConsumerSettings,
  channel: ConfirmChannel,
  raw: ConsumeMessage,
  error: unknown,
): Promise<void> {
  const attempt = Number(raw.properties.headers?.['x-attempt'] ?? 0) + 1;
  const delays = settings.retryDelaysMs ?? RETRY_STEPS.map((step) => step.ms);
  const exhausted = attempt > delays.length;
  const exchange = exhausted ? DLQ_EXCHANGE : RETRY_EXCHANGE;
  const key = exhausted ? `${settings.queue}.dlq` : `${settings.queue}.retry.${retryName(attempt - 1)}`;
  channel.publish(exchange, key, raw.content, {
    persistent: true,
    ...(typeof raw.properties.messageId === 'string' ? { messageId: raw.properties.messageId } : {}),
    contentType: 'application/json',
    headers: { ...raw.properties.headers, 'x-attempt': attempt, 'x-error': errorText(error) },
  });
  await channel.waitForConfirms();
  channel.ack(raw);
}

function retryName(index: number): string {
  return RETRY_STEPS[index]?.name ?? String(index);
}

/**
 * Runs the handler for one message. The inbox row and the handler's work share one transaction, so a
 * failure leaves no inbox row. A message id already in the inbox is a duplicate: it is acked and the
 * handler does not run.
 */
async function handleMessage(settings: ConsumerSettings, channel: ConfirmChannel, raw: ConsumeMessage): Promise<void> {
  const parent = contextFrom(raw.properties.headers);
  const span = tracer.startSpan(`process ${raw.fields.routingKey}`, { kind: SpanKind.CONSUMER }, parent);
  await context.with(trace.setSpan(parent, span), async () => {
    try {
      await processMessage(settings, channel, raw, span);
    } finally {
      span.end();
    }
  });
}

async function processMessage(
  settings: ConsumerSettings,
  channel: ConfirmChannel,
  raw: ConsumeMessage,
  span: Span,
): Promise<void> {
  const conn = await settings.pool.getConnection();
  try {
    const messageId = z.string().min(1).parse(raw.properties.messageId);
    const event = parseEnvelope(raw.content);
    span.updateName(`process ${event.type}`);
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
    span.setStatus({ code: SpanStatusCode.ERROR, message: errorText(error) });
    await conn.rollback().catch(() => undefined);
    settings.onError?.(error);
    await sendToRetryOrDlq(settings, channel, raw, error);
  } finally {
    conn.release();
  }
}

/** Handles one message. When it can be neither acked nor retried, closes the channel so the broker delivers it again. */
async function settleMessage(settings: ConsumerSettings, channel: ConfirmChannel, raw: ConsumeMessage): Promise<void> {
  try {
    await handleMessage(settings, channel, raw);
  } catch (error) {
    settings.onError?.(error);
    await channel.close().catch(() => undefined);
  }
}

/**
 * Declares the main quorum queue, one retry queue per delay (message TTL, then back to the main queue)
 * and the DLQ.
 */
async function declareTopology(settings: ConsumerSettings, channel: ConfirmChannel): Promise<void> {
  const { queue } = settings;
  await channel.assertQueue(queue, { durable: true, arguments: { 'x-queue-type': 'quorum' } });
  await channel.bindQueue(queue, RETRY_EXCHANGE, queue);
  const delays = settings.retryDelaysMs ?? RETRY_STEPS.map((step) => step.ms);
  for (const [index, ttl] of delays.entries()) {
    const name = `${queue}.retry.${retryName(index)}`;
    await channel.assertQueue(name, {
      durable: true,
      arguments: { 'x-message-ttl': ttl, 'x-dead-letter-exchange': RETRY_EXCHANGE, 'x-dead-letter-routing-key': queue },
    });
    await channel.bindQueue(name, RETRY_EXCHANGE, name);
  }
  await channel.assertQueue(`${queue}.dlq`, { durable: true });
  await channel.bindQueue(`${queue}.dlq`, DLQ_EXCHANGE, `${queue}.dlq`);
}

/**
 * Declares the service's quorum queue, binds it to bp.events and runs the handler for every message
 * with inbox dedupe. After a broker restart it subscribes again. Resolves once the first subscription is ready.
 */
export async function consume(settings: ConsumerSettings): Promise<Consumer> {
  let stopped = false;
  let current: ConfirmChannel | undefined;
  let consumerTag = '';
  const handling = new Set<Promise<void>>();

  async function subscribe(): Promise<ConfirmChannel> {
    const channel = await settings.broker.confirmChannel();
    await declareTopology(settings, channel);
    for (const pattern of settings.bindings) await channel.bindQueue(settings.queue, EXCHANGE, pattern);
    await channel.prefetch(10);
    const consumer = await channel.consume(settings.queue, (raw) => {
      if (raw === null) return;
      const work = settleMessage(settings, channel, raw).finally(() => handling.delete(work));
      handling.add(work);
    });
    consumerTag = consumer.consumerTag;
    return channel;
  }

  async function keepSubscribed(onReady: () => void): Promise<void> {
    while (!stopped) {
      try {
        const channel = await subscribe();
        current = channel;
        onReady();
        if (stopped) await channel.close().catch(() => undefined);
        await new Promise<void>((resolve) => {
          if (stopped) resolve();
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
    /** Takes no new messages and lets the ones in progress finish before it closes the channel. */
    async stop() {
      stopped = true;
      await current?.cancel(consumerTag).catch(() => undefined);
      await Promise.allSettled(handling);
      await current?.close().catch(() => undefined);
      await loop;
    },
  };
}
