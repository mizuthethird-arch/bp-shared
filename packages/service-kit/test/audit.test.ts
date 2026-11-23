import { describe, expect, it, vi } from 'vitest';
import type { PoolConnection } from 'mysql2/promise';
import { createAudit } from '../src/audit.js';
import { createOutbox } from '../src/messaging/outbox.js';

function fakeTx() {
  const query = vi.fn().mockResolvedValue([[]]);
  return { tx: { query } as unknown as PoolConnection, query };
}

const audit = createAudit(createOutbox({ producer: 'venue', venueId: 'bar-praza' }));

function enqueued(query: ReturnType<typeof vi.fn>) {
  const [sql, params] = query.mock.calls[0] as [string, [string, string, string, Date]];
  return { sql, type: params[1], payload: JSON.parse(params[2]) as { producer: string; data: Record<string, unknown> } };
}

describe('createAudit', () => {
  it('writes an audit.entry message to the outbox on the caller transaction', async () => {
    const { tx, query } = fakeTx();
    await audit(tx, {
      actor_kind: 'staff',
      actor_id: 'staff-1',
      action: 'venue.pause',
      entity: 'venue',
      entity_id: 'bar-praza',
      data: { duration: '15m' },
      request_id: 'req-1',
    });
    const { sql, type, payload } = enqueued(query);
    expect(sql).toContain('INSERT INTO outbox');
    expect(type).toBe('audit.entry');
    expect(payload.producer).toBe('venue');
    expect(payload.data).toEqual({
      actor_kind: 'staff',
      actor_id: 'staff-1',
      action: 'venue.pause',
      entity: 'venue',
      entity_id: 'bar-praza',
      data: { duration: '15m' },
      ip_hash: null,
      request_id: 'req-1',
    });
  });

  it('fills actor, entity, data, ip hash and request id with null or {} when the event has none', async () => {
    const { tx, query } = fakeTx();
    await audit(tx, { action: 'login.rate_limited' });
    expect(enqueued(query).payload.data).toEqual({
      actor_kind: null,
      actor_id: null,
      action: 'login.rate_limited',
      entity: null,
      entity_id: null,
      data: {},
      ip_hash: null,
      request_id: null,
    });
  });

  it('replaces secrets in data before they reach the outbox', async () => {
    const { tx, query } = fakeTx();
    await audit(tx, { action: 'password.reset', data: { password: 'hunter2', pin: '1234', reason: 'forgot' } });
    expect(enqueued(query).payload.data['data']).toEqual({
      password: '[REDACTED]',
      pin: '[REDACTED]',
      reason: 'forgot',
    });
  });

  it('rejects an entry without an action and writes nothing', async () => {
    const { tx, query } = fakeTx();
    await expect(audit(tx, { action: '' })).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });
});
