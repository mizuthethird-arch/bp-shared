import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';
import { loadYaml } from './specs.js';

type AsyncApiDoc = {
  operations: Record<string, { action?: string; channel?: { $ref?: string } }>;
  components: {
    messages: Record<
      string,
      {
        payload: {
          properties: {
            producer?: { const?: string };
            data: { additionalProperties?: boolean; required?: string[]; properties: Record<string, unknown> };
          };
        };
      }
    >;
  };
};

describe('notify contract fields (T210)', () => {
  it('order.created accepts and keeps optional customer_email, customer_id, and locale while still accepting the old payload', () => {
    const schema = eventSchemas['order.created'];
    const base = {
      id: randomUUID(),
      type: 'order.created' as const,
      occurred_at: '2026-12-07T12:00:00.000Z',
      producer: 'ordering' as const,
      venue_id: 'venue-1',
      data: {
        order_id: 'ord-1',
        number: 1,
        channel: 'pwa',
        total_cents: 1200,
        pickup_at: '2026-12-07T12:30:00.000Z',
      },
    };

    const oldResult = schema.safeParse(base);
    expect(oldResult.success).toBe(true);

    const withContact = schema.safeParse({
      ...base,
      data: {
        ...base.data,
        customer_email: 'ana@example.com',
        customer_id: 'cust-1',
        locale: 'gl',
      },
    });
    expect(withContact.success).toBe(true);
    if (withContact.success) {
      expect(withContact.data.data).toMatchObject({
        customer_email: 'ana@example.com',
        customer_id: 'cust-1',
        locale: 'gl',
      });
    }

    const withNulls = schema.safeParse({
      ...base,
      data: {
        ...base.data,
        customer_email: null,
        customer_id: null,
      },
    });
    expect(withNulls.success).toBe(true);
  });

  it('customer.export_ready exists with its five required keys and additionalProperties: false', () => {
    const asyncapi = loadYaml('asyncapi.yaml') as unknown as AsyncApiDoc;
    const msg = asyncapi.components.messages['customer.export_ready'];
    expect(msg).toBeDefined();
    expect(msg?.payload.properties.producer?.const).toBe('customers');
    expect(msg?.payload.properties.data.additionalProperties).toBe(false);
    expect(msg?.payload.properties.data.required?.slice().sort()).toEqual([
      'customer_id',
      'email',
      'expires_at',
      'export_url',
      'locale',
    ]);

    const schema = eventSchemas['customer.export_ready' as keyof typeof eventSchemas];
    expect(schema).toBeDefined();
    const valid = {
      id: randomUUID(),
      type: 'customer.export_ready',
      occurred_at: '2026-12-07T12:00:00.000Z',
      producer: 'customers',
      venue_id: 'venue-1',
      data: {
        customer_id: 'cust-1',
        email: 'ana@example.com',
        export_url: 'https://exports.barpraza.gal/123',
        expires_at: '2026-12-08T12:00:00.000Z',
        locale: 'gl',
      },
    };
    expect(schema.safeParse(valid).success).toBe(true);
    expect(schema.safeParse({ ...valid, data: { ...valid.data, extra: 'x' } }).success).toBe(false);
    const { export_url: _u, ...missing } = valid.data;
    expect(schema.safeParse({ ...valid, data: missing }).success).toBe(false);
  });

  it('declares notifyConsumeCustomerExportReady operation in asyncapi.yaml', () => {
    const asyncapi = loadYaml('asyncapi.yaml') as unknown as AsyncApiDoc;
    const op = asyncapi.operations['notifyConsumeCustomerExportReady'];
    expect(op).toBeDefined();
    expect(op?.action).toBe('receive');
    expect(op?.channel?.$ref).toBe('#/channels/customer.export_ready');
  });
});
