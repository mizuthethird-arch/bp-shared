import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';
import { loadYaml } from './specs.js';

type Property = { type?: string | string[]; minimum?: number; maximum?: number; maxLength?: number; default?: number; items?: { $ref?: string } };
type Schema = { required?: string[]; additionalProperties?: boolean; properties?: Record<string, Property> };
type Content = { content?: Record<string, { schema?: { $ref?: string } }> };
type Operation = {
  operationId?: string;
  'x-access'?: string;
  'x-skeleton'?: boolean;
  parameters?: { name: string; in: string; required?: boolean; schema: Property }[];
  requestBody?: Content;
  responses: Record<string, Content>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};
type AsyncApi = { operations: Record<string, { action?: string; channel?: { $ref?: string } }> };

const growth = loadYaml('openapi/growth.yaml') as unknown as Spec;
const customers = loadYaml('openapi/customers.yaml') as unknown as Spec;
const asyncapi = loadYaml('asyncapi.yaml') as unknown as AsyncApi;

const rate = growth.paths['/orders/{id}/feedback']?.post;
const list = growth.paths['/feedback']?.get;
const schemas = growth.components.schemas;
const bodyOf = (content?: Content) => content?.content?.['application/json']?.schema?.$ref;
const envelope = (type: string, producer: string, data: object) => ({
  id: randomUUID(), type, occurred_at: '2026-12-21T12:00:00.000Z', producer, venue_id: 'v', data,
});

describe('T228 order rating contract', () => {
  it('growth takes the rating of a guest with the tracking token', () => {
    expect(rate?.operationId).toBe('postOrdersByIdFeedback');
    expect(rate?.['x-access']).toBe('pub');
    expect(rate?.['x-skeleton']).toBeUndefined();
    expect(rate?.parameters?.find((parameter) => parameter.name === 'X-Tracking-Token')).toMatchObject({ in: 'header', required: true });
    expect(Object.keys(rate?.responses ?? {})).toEqual(['201', '400', '404', '409', '429']);
    expect(bodyOf(rate?.requestBody)).toBe('#/components/schemas/FeedbackInput');
    expect(bodyOf(rate?.responses['201'])).toBe('#/components/schemas/Feedback');
    expect(growth.info.version).toBe('0.4.0');
  });

  it('customers no longer has the rating route, a breaking change', () => {
    expect(customers.paths['/orders/{id}/feedback']).toBeUndefined();
    expect(customers.info.version).toBe('2.0.0');
  });

  it('a rating is 1 to 5 with an optional short comment', () => {
    const input = schemas.FeedbackInput;
    expect(input?.required).toEqual(['rating']);
    expect(input?.additionalProperties).toBe(false);
    expect(input?.properties?.['rating']).toMatchObject({ type: 'integer', minimum: 1, maximum: 5 });
    expect(input?.properties?.['comment']).toMatchObject({ type: ['string', 'null'], maxLength: 500 });
  });

  it('staff with reports.view read the ratings page by page', () => {
    expect(list?.operationId).toBe('getFeedback');
    expect(list?.['x-access']).toBe('admin:reports.view');
    expect(list?.['x-skeleton']).toBeUndefined();
    expect(list?.parameters?.map((parameter) => [parameter.name, parameter.in])).toEqual([['cursor', 'query'], ['limit', 'query']]);
    expect(list?.parameters?.[1]?.schema).toMatchObject({ minimum: 1, maximum: 100, default: 50 });
    expect(Object.keys(list?.responses ?? {})).toEqual(['200', '400', '401', '403']);
    expect(bodyOf(list?.responses['200'])).toBe('#/components/schemas/FeedbackPage');
  });

  it('a page has the ratings and the next cursor', () => {
    expect(schemas.FeedbackPage?.required).toEqual(['items', 'next_cursor']);
    expect(schemas.FeedbackPage?.properties?.['items']?.items?.$ref).toBe('#/components/schemas/Feedback');
    expect(schemas.FeedbackPage?.properties?.['next_cursor']?.type).toEqual(['string', 'null']);
    expect(schemas.Feedback?.required).toEqual(['id', 'order_id', 'order_number', 'rating', 'comment', 'created_at']);
    expect(schemas.Feedback?.additionalProperties).toBe(false);
    expect(schemas.Feedback?.properties?.['order_number']?.type).toBe('integer');
    expect(schemas.Feedback?.properties?.['comment']?.type).toEqual(['string', 'null']);
  });
});

describe('T228 rating events', () => {
  const received = { feedback_id: 'f-1', order_id: 'o-1', number: 44, rating: 2 };
  const isReceived = (data: object) => eventSchemas['feedback.received'].safeParse(envelope('feedback.received', 'growth', data)).success;
  const isAlert = (data: object) => eventSchemas['alert.raised'].safeParse(envelope('alert.raised', 'notify', data)).success;

  it('feedback.received carries the order and the rating', () => {
    expect(eventSchemas['feedback.received'].parse(envelope('feedback.received', 'growth', received)).data).toEqual(received);
  });

  it.each([
    ['the comment', { ...received, comment: 'Llegó frío' }],
    ['a rating as text', { ...received, rating: '2' }],
    ['a number as text', { ...received, number: '44' }],
    ['no feedback_id', { order_id: 'o-1', number: 44, rating: 2 }],
  ])('feedback.received refuses %s', (_name, data) => {
    expect(eventSchemas['feedback.received']).toBeDefined();
    expect(isReceived(data)).toBe(false);
  });

  it('growth publishes feedback.received and notify consumes it', () => {
    const actions = Object.entries(asyncapi.operations)
      .filter(([, operation]) => operation.channel?.$ref === '#/channels/feedback.received')
      .map(([name, operation]) => [name, operation.action]);
    expect(actions).toEqual([
      ['growthPublishFeedbackReceived', 'send'],
      ['notifyConsumeFeedbackReceived', 'receive'],
    ]);
  });

  it('alert.raised carries a low rating for the owner', () => {
    const data = { kind: 'low_rating', roles: ['owner'], order_id: 'o-1', number: 44, rating: 2 };
    expect(isAlert(data)).toBe(true);
    expect(isAlert({ ...data, rating: '2' })).toBe(false);
    expect(isAlert({ kind: 'late_order', roles: ['owner'], order_id: 'o-1', number: 44, minutes: 12 })).toBe(true);
  });
});
