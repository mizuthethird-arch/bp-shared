import { SpanKind, trace } from '@opentelemetry/api';
import type { ConfirmChannel } from 'amqplib';
import type { RowDataPacket } from 'mysql2/promise';
import type { DbPool } from '../db.js';
import { EXCHANGE, type Broker } from './broker.js';
import { contextFrom, headersFor, tracer } from './tracing.js';

const PURGE_EVERY_MS = 60 * 60 * 1000;

export interface RelaySettings {
  pool: DbPool;
  broker: Broker;
  /** Pause between polls. Default 250 ms. */
  intervalMs?: number;
  /** Rows published per poll. Default 100. */
  batchSize?: number;
  /** Published rows older than this many days are deleted. Default 7. */
  retentionDays?: number;
  onError?: (error: unknown) => void;
}

export interface Relay {
  start(): void;
  stop(): Promise<void>;
}

/**
 * Publishes the outbox rows to bp.events. Each poll locks a batch with FOR UPDATE SKIP LOCKED, publishes
 * it with publisher confirms and sets published_at only after the broker confirmed, so a crash or a
 * broker restart repeats a row instead of losing it. Published rows are purged after the retention days.
 * The batch is read with READ COMMITTED: the gap locks of the default level make the writers of the service wait and deadlock.
 */
export function createRelay(settings: RelaySettings): Relay {
  const { pool, broker, intervalMs = 250, batchSize = 100, retentionDays = 7, onError } = settings;
  let running = false;
  let loop: Promise<void> | undefined;
  let channel: ConfirmChannel | undefined;
  let lastPurge = 0;

  async function publishBatch(): Promise<void> {
    const conn = await pool.getConnection();
    let ids: string[] = [];
    try {
      await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await conn.beginTransaction();
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT id, type, payload FROM outbox WHERE published_at IS NULL ORDER BY occurred_at, id LIMIT ? FOR UPDATE SKIP LOCKED',
        [batchSize],
      );
      ids = rows.map((row) => String(row['id']));
      if (rows.length > 0) {
        channel ??= await broker.confirmChannel();
        for (const row of rows) {
          const { traceparent, ...envelope } = row['payload'] as { traceparent?: string };
          const parent = contextFrom({ traceparent });
          const span = tracer.startSpan(`publish ${String(row['type'])}`, { kind: SpanKind.PRODUCER }, parent);
          channel.publish(EXCHANGE, String(row['type']), Buffer.from(JSON.stringify(envelope)), {
            persistent: true,
            messageId: String(row['id']),
            contentType: 'application/json',
            headers: headersFor(trace.setSpan(parent, span)),
          });
          span.end();
        }
        await channel.waitForConfirms();
        await conn.query('UPDATE outbox SET published_at = NOW(3), attempts = attempts + 1 WHERE id IN (?)', [ids]);
      }
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      channel = undefined;
      if (ids.length > 0) await pool.query('UPDATE outbox SET attempts = attempts + 1 WHERE id IN (?)', [ids]);
      throw error;
    } finally {
      conn.release();
    }
  }

  async function purge(): Promise<void> {
    if (Date.now() - lastPurge < PURGE_EVERY_MS) return;
    lastPurge = Date.now();
    await pool.query('DELETE FROM outbox WHERE published_at < NOW(3) - INTERVAL ? DAY', [retentionDays]);
  }

  async function run(): Promise<void> {
    while (running) {
      try {
        await publishBatch();
        await purge();
      } catch (error) {
        onError?.(error);
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      loop = run();
    },
    async stop() {
      running = false;
      await loop;
      loop = undefined;
      const open = channel;
      channel = undefined;
      await open?.close().catch(() => undefined);
    },
  };
}
