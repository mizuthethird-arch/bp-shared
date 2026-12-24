import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/generated/events.js';
import { contractsDir, loadYaml } from './specs.js';

type Schema = {
  $ref?: string;
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, { type?: string | string[]; enum?: unknown[]; pattern?: string; minLength?: number }>;
};
type Operation = {
  'x-access': string;
  'x-skeleton'?: boolean;
  parameters?: { $ref?: string; name?: string; in?: string }[];
  responses: Record<string, { content?: Record<string, { schema?: Schema }> }>;
};
type Spec = { info: { version: string }; paths: Record<string, Record<string, Operation>>; components: { schemas: Record<string, Schema> } };

const load = (service: string) => loadYaml(`openapi/${service}.yaml`) as unknown as Spec;
const schemasOf = (service: string) => load(service).components.schemas;

const integrations = 'admin:integrations.manage';
const ordersView = 'admin:orders.view';
const contentManage = 'admin:content.manage';

describe('the routes of the channels group', () => {
  it.each([
    ['channels', 'post', '/webhooks/aggregators/{provider}', 'hook', 'Received'],
    ['channels', 'get', '/channels', integrations, 'ChannelList'],
    ['channels', 'put', '/channels/{id}', integrations, 'Channel'],
    ['channels', 'post', '/channels/{id}/pause', integrations, 'Channel'],
    ['channels', 'post', '/channels/{id}/menu-sync', integrations, 'MenuSync'],
    ['channels', 'get', '/external-orders', ordersView, 'ExternalOrderList'],
    ['channels', 'get', '/integrations', integrations, 'IntegrationList'],
    ['channels', 'get', '/whatsapp/threads', ordersView, 'WhatsappThreadList'],
    ['channels', 'get', '/api-keys', integrations, 'ApiKeyList'],
    ['channels', 'post', '/api-keys', integrations, 'ApiKeyCreated'],
    ['channels', 'get', '/webhook-subscriptions', integrations, 'WebhookSubscriptionList'],
    ['channels', 'post', '/webhook-subscriptions', integrations, 'WebhookSubscriptionCreated'],
    ['channels', 'patch', '/webhook-subscriptions/{id}', integrations, 'WebhookSubscription'],
    ['channels', 'post', '/webhook-subscriptions/{id}/rotate-secret', integrations, 'WebhookSubscriptionCreated'],
    ['channels', 'get', '/webhook-deliveries', integrations, 'WebhookDeliveryList'],
    ['channels', 'get', '/public/orders', 'pub', 'PublicOrderPage'],
    ['notify', 'post', '/webhooks/whatsapp', 'hook', 'Received'],
    ['notify', 'post', '/webhooks/sms/{provider}', 'hook', 'Received'],
    ['notify', 'post', '/internal/review-messages', 'sys', 'MessageSent'],
    ['ordering', 'get', '/internal/orders', 'sys', 'InternalOrderPage'],
    ['ordering', 'post', '/internal/channel-orders', 'sys', 'ChannelOrderPlaced'],
    ['venue', 'get', '/integrations/google-business', integrations, 'GoogleListing'],
    ['venue', 'post', '/integrations/google-business/sync', integrations, 'GoogleListing'],
    ['growth', 'post', '/review-requests/send', 'admin:growth.manage', 'ReviewRequest'],
    ['content', 'get', '/social/posts', contentManage, 'SocialPostList'],
    ['content', 'post', '/social/posts', contentManage, 'SocialPost'],
    ['content', 'post', '/social/posts/{id}/retry', contentManage, 'SocialPost'],
  ])('%s %s %s is for %s and answers %s', (service, method, path, access, schema) => {
    const operation = load(service).paths[path]?.[method];
    expect(operation?.['x-access']).toBe(access);
    expect(operation?.['x-skeleton']).toBeUndefined();
    const answer = operation?.responses['200'] ?? operation?.responses['201'];
    expect(answer?.content?.['application/json']?.schema).toEqual({ $ref: `#/components/schemas/${schema}` });
    expect(schemasOf(service)[schema]?.additionalProperties).toBe(false);
  });

  it.each([
    ['channels', '/webhooks/aggregators/{provider}'],
    ['notify', '/webhooks/whatsapp'],
    ['notify', '/webhooks/sms/{provider}'],
  ])('answers 401 to a webhook of %s %s with a bad signature', (service, path) => {
    expect(load(service).paths[path]?.['post']?.responses['401']).toBeDefined();
  });

  it('needs an Idempotency-Key to place an order of a channel', () => {
    expect(load('ordering').paths['/internal/channel-orders']?.['post']?.parameters).toEqual([
      { $ref: '#/components/parameters/IdempotencyKey' },
    ]);
  });

  it('shows a secret only when it is created', () => {
    expect(schemasOf('channels')['ApiKey']?.properties).not.toHaveProperty('secret');
    expect(schemasOf('channels')['WebhookSubscription']?.properties).not.toHaveProperty('secret');
    expect(schemasOf('channels')['Channel']?.properties).not.toHaveProperty('key');
  });

  it.each(['InternalOrderPage', 'PublicOrder'])('keeps personal data out of %s', (schema) => {
    const service = schema === 'PublicOrder' ? 'channels' : 'ordering';
    expect(JSON.stringify(schemasOf(service)[schema])).not.toMatch(/customer|phone|email|note/);
  });

  it.each([
    ['https://example.com/hook', true],
    ['http://example.com/hook', false],
  ])('takes %s as a webhook address: %s', (url, isValid) => {
    const pattern = schemasOf('channels')['WebhookSubscriptionInput']?.properties?.['url']?.pattern;
    expect(new RegExp(String(pattern)).test(url)).toBe(isValid);
  });

  it('releases contracts 0.80.0 with every changed contract one minor version up', () => {
    const pkg = JSON.parse(readFileSync(join(contractsDir, 'package.json'), 'utf8')) as { version: string };
    expect(pkg.version).toBe('0.80.0');
    const versions = ['channels', 'notify', 'ordering', 'venue', 'growth', 'content'].map((s) => load(s).info.version);
    expect(versions).toEqual(['0.3.0', '0.8.0', '0.16.0', '0.10.0', '0.8.0', '0.7.0']);
  });
});

describe('whatsapp.message_received', () => {
  const event = {
    id: randomUUID(),
    type: 'whatsapp.message_received',
    producer: 'notify',
    occurred_at: '2026-12-23T12:00:00.000Z',
    venue_id: 'venue',
    data: { message_id: 'wamid.1', phone: '34600111222', text: 'Hola', sent_at: '2026-12-23T12:00:00.000Z' },
  };

  it('takes a message', () => {
    expect(eventSchemas['whatsapp.message_received'].safeParse(event).success).toBe(true);
  });

  it('refuses a message without phone or with another field', () => {
    const { phone: _phone, ...data } = event.data;
    expect(eventSchemas['whatsapp.message_received'].safeParse({ ...event, data }).success).toBe(false);
    const extra = { ...event, data: { ...event.data, name: 'Ana' } };
    expect(eventSchemas['whatsapp.message_received'].safeParse(extra).success).toBe(false);
  });
});
