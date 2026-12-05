import { describe, expect, it } from 'vitest';
import { expectEventMatches, expectMatchesOpenApi } from '../src/index.js';

describe('expectMatchesOpenApi', () => {
  it('accepts a declared status with a body that fits the schema', () => {
    const body = { accepting_orders: true, paused: false, pause: null, open_now: true, closes_at: null, demo_mode: false, closed_reason: null };
    expect(() => expectMatchesOpenApi({ status: 200, body }, 'venue', 'venueStatus')).not.toThrow();
  });

  it('accepts a declared status that has no body schema', () => {
    expect(() => expectMatchesOpenApi({ status: 401, body: {} }, 'venue', 'venueStatus')).not.toThrow();
  });

  it('rejects a status the operation does not declare', () => {
    expect(() => expectMatchesOpenApi({ status: 418, body: {} }, 'venue', 'venueStatus')).toThrow(
      'does not declare status 418',
    );
  });

  it('rejects a body that breaks the schema', () => {
    expect(() => expectMatchesOpenApi({ status: 200, body: { nope: true } }, 'venue', 'venueStatus')).toThrow(
      'body does not match',
    );
  });

  it('rejects an unknown operation or service', () => {
    expect(() => expectMatchesOpenApi({ status: 200, body: {} }, 'venue', 'missing')).toThrow('operation missing');
    expect(() => expectMatchesOpenApi({ status: 200, body: {} }, 'nope', 'x')).toThrow('nope');
  });
});

const event = {
  id: '6f1d0a8e-7a53-4f4e-9d16-0b9c5f6d1a11',
  type: 'device.revoked',
  occurred_at: '2026-01-01T10:00:00.000Z',
  producer: 'identity',
  venue_id: 'v1',
  data: { device_id: 'd1', venue_id: 'v1', revoked_by: null },
};

describe('expectEventMatches', () => {
  it('accepts an event that fits its schema', () => {
    expect(() => expectEventMatches(event, 'device.revoked')).not.toThrow();
  });

  it('rejects an event with a wrong payload', () => {
    expect(() => expectEventMatches({ ...event, data: {} }, 'device.revoked')).toThrow('device.revoked');
  });

  it('rejects an unknown event name', () => {
    expect(() => expectEventMatches(event, 'nope.nope')).toThrow('unknown event nope.nope');
  });
});
