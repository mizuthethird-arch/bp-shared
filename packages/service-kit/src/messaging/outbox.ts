import { randomUUID } from 'node:crypto';
import { eventSchemas, type eventDataSchemas } from '@barpraza/contracts';
import type { PoolConnection } from 'mysql2/promise';
import { currentTraceparent } from './tracing.js';
import type { z } from 'zod';

type EventName = keyof typeof eventSchemas;
type EventData<N extends EventName> = z.input<(typeof eventDataSchemas)[N]>;

export interface OutboxSettings {
  /** Name of the service that produces the events, for example "venue". */
  producer: string;
  venueId: string;
}

export interface Outbox {
  enqueue<N extends EventName>(tx: PoolConnection, type: N, data: EventData<N>): Promise<string>;
}

/**
 * Creates the writer for the service's outbox table. enqueue() builds the AsyncAPI envelope, checks it
 * with the contracts zod schema and inserts it on the caller's transaction, so the event is saved only
 * if the state change is. When a span is active its traceparent is stored beside the envelope, so the relay
 * and the consumers continue the same trace. It returns the event id.
 */
export function createOutbox(settings: OutboxSettings): Outbox {
  return {
    async enqueue(tx, type, data) {
      const envelope = eventSchemas[type].parse({
        id: randomUUID(),
        type,
        occurred_at: new Date().toISOString(),
        producer: settings.producer,
        venue_id: settings.venueId,
        data,
      });
      await tx.query('INSERT INTO outbox (id, type, payload, occurred_at) VALUES (?, ?, ?, ?)', [
        envelope.id,
        envelope.type,
        JSON.stringify({ ...envelope, traceparent: currentTraceparent() }),
        new Date(envelope.occurred_at),
      ]);
      return envelope.id;
    },
  };
}
