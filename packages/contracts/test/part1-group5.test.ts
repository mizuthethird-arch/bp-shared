import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = {
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, { pattern?: string; minLength?: number; maxLength?: number }>;
};
type Operation = { 'x-access': string; 'x-skeleton'?: boolean };
type Spec = { paths: Record<string, Record<string, Operation>>; components: { schemas: Record<string, Schema> } };

const load = (service: string) => loadYaml(`openapi/${service}.yaml`) as unknown as Spec;
const schemasOf = (service: string) => load(service).components.schemas;
const operation = (service: string, method: string, path: string) => load(service).paths[path]?.[method];

describe('part 1 group 5', () => {
  it.each([
    ['booking', 'post', '/reservations', 'pub'],
    ['booking', 'get', '/reservations', 'admin:reservations.manage'],
    ['booking', 'get', '/reservations/availability', 'pub'],
    ['booking', 'post', '/reservations/manual', 'admin:reservations.manage'],
    ['booking', 'patch', '/reservations/{id}', 'admin:reservations.manage'],
    ['booking', 'get', '/events/{id}/rsvp', 'pub'],
    ['booking', 'post', '/events/{id}/rsvp', 'pub'],
    ['booking', 'delete', '/events/{id}/rsvp/{rsvp_id}', 'pub'],
    ['booking', 'get', '/events/{id}/rsvps', 'admin:reservations.manage'],
    ['booking', 'post', '/waitlist', 'pub'],
    ['booking', 'get', '/waitlist', 'admin:reservations.manage'],
    ['booking', 'post', '/waitlist/notify', 'admin:reservations.manage'],
    ['growth', 'post', '/gift-cards', 'pub'],
    ['growth', 'get', '/gift-cards', 'admin:growth.manage'],
    ['growth', 'get', '/gift-cards/{id}', 'pub'],
    ['growth', 'get', '/gift-cards/{id}/movements', 'admin:growth.manage'],
    ['growth', 'post', '/gift-cards/issue', 'admin:growth.manage'],
    ['growth', 'post', '/gift-cards/balance', 'pub'],
    ['growth', 'post', '/gift-cards/redeem', 'pub'],
    ['payments', 'post', '/internal/gift-cards/{id}/session', 'sys'],
    ['payments', 'post', '/internal/gift-cards/{id}/sale', 'sys'],
    ['payments', 'post', '/internal/orders/{id}/gift-payments', 'sys'],
    ['ordering', 'post', '/internal/orders/{id}/status', 'sys'],
    ['ops', 'post', '/sync', 'admin:console.status'],
    ['reports', 'post', '/analytics/events', 'pub'],
    ['reports', 'post', '/analytics/errors', 'pub'],
    ['notify', 'post', '/internal/notifications', 'sys'],
  ])('%s: %s %s is ready for %s', (service, method, path, access) => {
    const route = operation(service, method, path);
    expect(route?.['x-access']).toBe(access);
    expect(route?.['x-skeleton']).toBeUndefined();
  });

  it.each([
    ['payments', '/gift-cards'],
    ['payments', '/gift-cards/redeem'],
    ['content', '/events/{id}/rsvp'],
    ['ordering', '/sync'],
  ])('%s no longer owns %s', (service, path) => {
    expect(load(service).paths[path]).toBeUndefined();
  });

  it.each([
    ['BPRZ-7K4M-2QXR-9TWB-C3HN', true],
    ['short', false],
    ['x'.repeat(41), false],
  ])('takes %s as a gift card code: %s', (code, isValid) => {
    const { minLength = 0, maxLength = 0 } = schemasOf('growth')['GiftCardCode']?.properties?.['code'] ?? {};
    expect(code.length >= minLength && code.length <= maxLength).toBe(isValid);
  });

  it.each([
    ['+34 600 123 456', true],
    ['600123456', true],
    ['12345', false],
    ['600-abc-456', false],
  ])('takes %s as a phone for a reservation: %s', (phone, isValid) => {
    const pattern = schemasOf('booking')['ReservationInput']?.properties?.['phone']?.pattern;
    expect(new RegExp(String(pattern)).test(phone)).toBe(isValid);
  });

  it.each([
    ['/menu/hamburguesas', true],
    ['/pedido?id=1', false],
    ['https://example.com', false],
  ])('takes %s as a counted page: %s', (page, isValid) => {
    const pattern = schemasOf('reports')['AnalyticsEvent']?.properties?.['page']?.pattern;
    expect(new RegExp(String(pattern)).test(page)).toBe(isValid);
  });

  it('counts only names and pages, never a person', () => {
    const event = schemasOf('reports')['AnalyticsEvent'];
    expect(Object.keys(event?.properties ?? {})).toEqual(['name', 'page', 'lang']);
    expect(event?.additionalProperties).toBe(false);
  });

  it('adds gift_card as a payment method', () => {
    const yaml = JSON.stringify(load('payments').components.schemas);
    expect(yaml).toContain('"wallet","gift_card"');
  });

  it('tells the staff when an approved action is refused', () => {
    expect(JSON.stringify(operation('ops', 'post', '/approvals'))).toContain('action_refused');
  });

  it('alerts the staff of a new reservation', () => {
    expect(JSON.stringify(schemasOf('notify'))).toContain('"reservation.created"');
  });
});
