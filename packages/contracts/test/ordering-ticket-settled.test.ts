import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';
import { loadYaml } from './specs.js';

type Schema = { safeParse: (value: unknown) => { success: boolean; data?: unknown } };
type AsyncApiDoc = {
  channels: Record<string, { address?: string }>;
  operations: Record<string, { action: string; channel: { $ref: string } }>;
};

const schemas: Record<string, Schema | undefined> = eventSchemas;

const parse = (value: unknown) => {
  const schema = schemas['ticket.settled'];
  if (schema === undefined) throw new Error('ticket.settled is missing from eventSchemas');
  return schema.safeParse(value);
};

const data = {
  order_id: 'ord-1',
  number: 12,
  channel: 'table',
  business_date: '2026-12-26',
  total_cents: 1850,
  placed_at: '2026-12-26T20:15:00.000Z',
  items: [
    { variant_id: 'var-1', name: 'Tortilla', qty: 1 },
    { variant_id: 'var-2', name: 'Albariño', qty: 3 },
  ],
};

const event = (changes: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  type: 'ticket.settled',
  occurred_at: '2026-12-26T22:00:00.000Z',
  producer: 'ordering',
  venue_id: 'venue-1',
  data: { ...data, ...changes },
});

describe('ticket.settled', () => {
  it('accepts a full event of bar, table and phone and keeps it as it is, also with total 0 and no items', () => {
    for (const changes of [
      { channel: 'table' },
      { channel: 'bar' },
      { channel: 'phone' },
      { total_cents: 0, items: [] },
    ]) {
      const full = event(changes);
      expect(parse(full), JSON.stringify(changes)).toMatchObject({ success: true });
      expect(parse(full).data).toEqual(full);
    }
  });

  it('refuses a missing field, the channel app and values outside the limits', () => {
    for (const field of Object.keys(data)) {
      expect(parse(event({ [field]: undefined })).success, `without ${field}`).toBe(false);
    }
    for (const changes of [
      { channel: 'app' },
      { total_cents: -1 },
      { items: [{ variant_id: 'var-1', name: 'Tortilla', qty: 0 }] },
    ]) {
      expect(parse(event(changes)).success, JSON.stringify(changes)).toBe(false);
    }
  });

  it('refuses an unknown field such as customer_name', () => {
    expect(parse(event({ customer_name: 'Ana' })).success).toBe(false);
    const item = { variant_id: 'var-1', name: 'Tortilla', qty: 1, customer_name: 'Ana' };
    expect(parse(event({ items: [item] })).success).toBe(false);
  });

  it('is published by ordering and consumed only by reports in asyncapi.yaml', () => {
    const spec = loadYaml('asyncapi.yaml') as unknown as AsyncApiDoc;
    expect(spec.channels['ticket.settled']?.address).toBe('ticket.settled');
    const names = (action: string) =>
      Object.entries(spec.operations)
        .filter(([, item]) => item.action === action && item.channel.$ref === '#/channels/ticket.settled')
        .map(([name]) => name);
    expect(names('send')).toEqual(['orderingPublishTicketSettled']);
    expect(names('receive')).toEqual(['reportsConsumeTicketSettled']);
  });
});
