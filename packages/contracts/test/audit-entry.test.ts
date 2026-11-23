import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';

const entry = (producer: string, data: Record<string, unknown> = {}) => ({
  id: '0b8f9d4e-5a52-4f0e-9c52-0f4f5f0a1b2c',
  type: 'audit.entry',
  occurred_at: '2026-01-01T00:00:00.000Z',
  producer,
  venue_id: 'bar-praza',
  data: {
    actor_kind: 'staff',
    actor_id: 'staff-1',
    action: 'venue.pause',
    entity: 'venue',
    entity_id: 'bar-praza',
    data: { duration: '15m' },
    ip_hash: null,
    request_id: null,
    ...data,
  },
});

describe('audit.entry', () => {
  it.each(['identity', 'venue', 'ordering'])('accepts an entry produced by %s', (producer) => {
    expect(eventSchemas['audit.entry'].safeParse(entry(producer)).success).toBe(true);
  });

  it('accepts null actor and entity for events without them, like login.rate_limited', () => {
    const parsed = eventSchemas['audit.entry'].safeParse(
      entry('identity', { actor_kind: null, actor_id: null, entity: null, entity_id: null }),
    );
    expect(parsed.success).toBe(true);
  });

  it('rejects data values that are not strings', () => {
    expect(eventSchemas['audit.entry'].safeParse(entry('venue', { data: { n: 1 } })).success).toBe(false);
  });
});
