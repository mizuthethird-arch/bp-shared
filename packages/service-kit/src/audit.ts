import type { PoolConnection } from 'mysql2/promise';
import type { Outbox } from './messaging/outbox.js';
import { redact } from './redact.js';

export interface AuditEntry {
  actor_kind?: string | null;
  actor_id?: string | null;
  /** What happened, for example "venue.pause". */
  action: string;
  entity?: string | null;
  entity_id?: string | null;
  /** Details of the event. Values under secret keys are replaced before the entry is saved. */
  data?: Record<string, string>;
  ip_hash?: string | null;
  request_id?: string | null;
}

export type Audit = (tx: PoolConnection, entry: AuditEntry) => Promise<string>;

/**
 * Creates the audit() function of a service. It writes an audit.entry message to the service's outbox on the
 * caller's transaction, so the entry is saved only if the business change is. bp-ops stores it in ops.audit_log.
 * It rejects an entry without an action, and the caller's transaction rolls back with it.
 */
export function createAudit(outbox: Outbox): Audit {
  return async (tx, entry) => {
    if (!entry.action) throw new Error('An audit entry needs an action');
    return outbox.enqueue(tx, 'audit.entry', {
      actor_kind: entry.actor_kind ?? null,
      actor_id: entry.actor_id ?? null,
      action: entry.action,
      entity: entry.entity ?? null,
      entity_id: entry.entity_id ?? null,
      data: redact(entry.data ?? {}),
      ip_hash: entry.ip_hash ?? null,
      request_id: entry.request_id ?? null,
    });
  };
}
