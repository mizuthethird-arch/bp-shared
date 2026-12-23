import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/generated/events.js';
import { contractsDir, loadYaml } from './specs.js';

type Schema = {
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, Schema & { enum?: string[]; pattern?: string }>;
  oneOf?: Schema[];
};
type Operation = {
  'x-access': string;
  'x-skeleton'?: boolean;
  parameters?: { name?: string }[];
  responses: Record<string, { content?: Record<string, { schema?: Schema }> }>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const load = (service: string) => loadYaml(`openapi/${service}.yaml`) as unknown as Spec;
const operation = (service: string, method: string, path: string) => load(service).paths[path]?.[method];

const take = 'admin:orders.take';
const view = 'admin:orders.view';
const bump = 'admin:console.status';
const manage = 'admin:schedule.manage';
const own = 'admin:timeclock.self';

describe('the routes of approvals, second factors, alerts, stations, rota and tips', () => {
  it.each([
    ['identity', 'get', '/me/mfa', 'auth', '200', 'MfaState'],
    ['identity', 'post', '/me/mfa/totp', 'auth', '200', 'TotpEnrolment'],
    ['identity', 'post', '/me/mfa/totp/confirm', 'auth', '200', 'RecoveryCodes'],
    ['identity', 'post', '/me/mfa/recovery-codes', 'auth', '200', 'RecoveryCodes'],
    ['identity', 'post', '/me/passkeys', 'auth', '201', 'Passkey'],
    ['ops', 'get', '/approvals', 'admin:audit.view', '200', 'ApprovalList'],
    ['ops', 'post', '/approvals', take, '201', 'ApprovalRequested'],
    ['ops', 'post', '/approvals/{id}/decide', take, '200', 'Approval'],
    ['payments', 'post', '/internal/orders/{id}/comps', 'sys', '201', 'Comp'],
    ['notify', 'get', '/alert-rules', 'admin:settings.manage', '200', 'AlertRules'],
    ['notify', 'put', '/alert-rules', 'admin:settings.manage', '200', 'AlertRules'],
    ['hardware', 'get', '/stations', view, '200', 'Stations'],
    ['hardware', 'put', '/stations', 'admin:hardware.manage', '200', 'Stations'],
    ['hardware', 'get', '/stations/{id}/queue', view, '200', 'StationQueue'],
    ['staffing', 'get', '/rota', manage, '200', 'Rota'],
    ['staffing', 'put', '/rota', manage, '200', 'Rota'],
    ['staffing', 'get', '/me/rota', own, '200', 'MyRota'],
    ['staffing', 'post', '/me/rota/calendar', own, '201', 'CalendarFeed'],
    ['staffing', 'get', '/me/tips', own, '200', 'MyTips'],
    ['staffing', 'get', '/tips/pools', manage, '200', 'TipPoolList'],
    ['staffing', 'post', '/tips/pools', manage, '201', 'TipPool'],
    ['staffing', 'patch', '/tips/pools/{id}', manage, '200', 'TipPool'],
    ['staffing', 'post', '/tips/pools/{id}/close', manage, '200', 'TipPool'],
    ['growth', 'get', '/promotions', 'admin:growth.manage', '200', 'PromotionList'],
  ])('%s %s %s is for %s and answers %s %s', (service, method, path, access, status, schema) => {
    const found = operation(service, method, path);
    expect(found?.['x-access']).toBe(access);
    expect(found?.['x-skeleton']).toBeUndefined();
    expect(found?.responses[status]?.content?.['application/json']?.schema).toEqual({
      $ref: `#/components/schemas/${schema}`,
    });
    expect(load(service).components.schemas[schema]?.additionalProperties).toBe(false);
  });

  it.each([
    ['identity', 'post', '/me/mfa/totp/disable', 'auth'],
    ['identity', 'delete', '/me/passkeys/{id}', 'auth'],
    ['ordering', 'post', '/internal/orders/{id}/cancel', 'sys'],
    ['hardware', 'post', '/stations/{id}/tickets/{ticketId}/bump', bump],
    ['hardware', 'post', '/stations/{id}/tickets/{ticketId}/recall', bump],
  ])('%s %s %s is for %s and answers without a body', (service, method, path, access) => {
    const found = operation(service, method, path);
    expect(found?.['x-access']).toBe(access);
    expect(found?.responses['204']?.content).toBeUndefined();
  });

  it.each(['/auth/passkey', '/auth/passkey/options'])('opens %s before the sign-in and limits it', (path) => {
    const found = operation('identity', 'post', path);
    expect(found?.['x-access']).toBe('pub');
    expect(found?.responses['429']).toBeDefined();
  });

  it('takes the second factor in the password sign-in', () => {
    const { properties, required } = load('identity').components.schemas['LoginRequest'] ?? {};
    expect(required).toEqual(['email', 'password']);
    expect(Object.keys(properties ?? {})).toEqual(expect.arrayContaining(['code', 'recovery_code']));
  });

  it('answers a wrong PIN, a lock, an old request and a refused action when deciding', () => {
    expect(Object.keys(operation('ops', 'post', '/approvals/{id}/decide')?.responses ?? {})).toEqual(
      ['200', '400', '401', '403', '404', '409', '410', '423', '503'],
    );
  });

  it('never needs a PIN to reject', () => {
    const [approve, reject] = load('ops').components.schemas['ApprovalDecision']?.oneOf ?? [];
    expect(approve?.required).toEqual(['decision', 'approver_id', 'pin']);
    expect(reject?.required).toEqual(['decision']);
  });

  it('serves the calendar feed as text/calendar without a session', () => {
    const feed = operation('staffing', 'get', '/rota/calendar/{file}');
    expect(feed?.['x-access']).toBe('pub');
    expect(Object.keys(feed?.responses['200']?.content ?? {})).toEqual(['text/calendar']);
  });

  it.each([
    ['23:30', true],
    ['07:00', true],
    ['24:00', false],
    ['7:00', false],
  ])('takes %s as a quiet hour: %s', (value, isValid) => {
    const pattern = load('notify').components.schemas['QuietHours']?.properties?.['from']?.pattern;
    expect(new RegExp(String(pattern)).test(value)).toBe(isValid);
  });

  it('releases contracts 0.75.0 with every changed contract one minor version up', () => {
    const pkg = JSON.parse(readFileSync(join(contractsDir, 'package.json'), 'utf8')) as { version: string };
    expect(pkg.version).toBe('0.75.0');
    expect(
      ['identity', 'ops', 'ordering', 'payments', 'notify', 'hardware', 'staffing', 'growth'].map(
        (service) => load(service).info.version,
      ),
    ).toEqual(['0.6.0', '0.3.0', '0.14.0', '0.9.0', '0.5.0', '0.4.0', '0.3.0', '0.5.0']);
  });
});

describe('the events', () => {
  const envelope = { id: randomUUID(), occurred_at: '2026-12-23T08:00:00.000Z', venue_id: 'venue' };
  const sent = (item: object) =>
    eventSchemas['order.items_sent'].safeParse({
      ...envelope,
      type: 'order.items_sent',
      producer: 'ordering',
      data: {
        order_id: 'o-1',
        item_ids: ['l-1'],
        station: 'kitchen',
        ticket: { number: '7', channel: 'table', table_label: 'Mesa 4', items: [{ id: 'l-1', name: 'Pulpo', qty: 1, note: null, ...item }] },
      },
    }).success;

  it('names the dish of a line sent to the kitchen, optionally', () => {
    expect(sent({ product_id: 'p-1' })).toBe(true);
    expect(sent({})).toBe(true);
    expect(sent({ customer: 'Ana' })).toBe(false);
  });

  it.each(['print_failed', 'data_request'])('raises an alert of kind %s', (kind) => {
    const alert = { ...envelope, type: 'alert.raised', producer: 'notify', data: { kind, roles: ['owner'] } };
    expect(eventSchemas['alert.raised'].safeParse(alert).success).toBe(true);
  });
});
