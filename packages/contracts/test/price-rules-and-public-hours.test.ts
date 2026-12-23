import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = {
  $ref?: string;
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, Schema>;
  items?: Schema;
  enum?: string[];
  pattern?: string;
};
type Operation = {
  operationId: string;
  'x-access': string;
  'x-skeleton'?: boolean;
  responses: Record<string, { content?: Record<string, { schema?: Schema }> }>;
};
type Spec = {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const catalog = loadYaml('openapi/catalog.yaml') as unknown as Spec;
const venue = loadYaml('openapi/venue.yaml') as unknown as Spec;
const { PriceRuleWrite, PriceRule, PriceOffer, MenuItem } = catalog.components.schemas;
const answerOf = (operation: Operation | undefined) =>
  operation?.responses['200']?.content?.['application/json']?.schema;

describe('T262 price rules', () => {
  it.each([
    ['/price-rules', 'post', 'postPriceRules', 'PriceRule', ['200', '401', '403', '422']],
    ['/price-rules/{id}', 'put', 'putPriceRulesById', 'PriceRule', ['200', '401', '403', '404', '422']],
    ['/admin/price-rules', 'get', 'getAdminPriceRules', 'AdminPriceRules', ['200', '401', '403']],
  ])('%s %s is for catalog.manage and answers %s', (path, method, operationId, schema, statuses) => {
    const operation = catalog.paths[path]?.[method];
    expect(operation?.operationId).toBe(operationId);
    expect(operation?.['x-access']).toBe('admin:catalog.manage');
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(answerOf(operation)).toEqual({ $ref: `#/components/schemas/${schema}` });
    expect(Object.keys(operation?.responses ?? {})).toEqual(statuses);
  });

  it('refuses unknown fields and offers three kinds, four scopes and the four channels', () => {
    expect(PriceRuleWrite?.additionalProperties).toBe(false);
    expect(PriceRuleWrite?.properties?.['kind']?.enum).toEqual(['percent', 'amount', 'fixed']);
    expect(PriceRuleWrite?.properties?.['scope']?.enum).toEqual(['all', 'category', 'product', 'variant']);
    expect(PriceRuleWrite?.properties?.['channels']?.items?.enum).toEqual(['app', 'bar', 'table', 'phone']);
    expect(PriceRule?.required).toContain('target_name');
  });

  it.each([
    ['24:00', true],
    ['23:59', true],
    ['24:01', false],
    ['25:00', false],
  ])('takes %s as the end of a window: %s', (time, isValid) => {
    expect(new RegExp(String(PriceRuleWrite?.properties?.['ends_at']?.pattern)).test(time)).toBe(isValid);
  });

  it('puts the offers on each size of the menu', () => {
    const variant = MenuItem?.properties?.['variants']?.items;
    expect(variant?.properties?.['offers']?.items).toEqual({ $ref: '#/components/schemas/PriceOffer' });
    expect(PriceOffer?.required).toEqual(['price_cents', 'days', 'starts_at', 'ends_at', 'channels']);
  });
});

describe('the public opening hours', () => {
  const schema = venue.components.schemas['PublicVenueHours'];

  it('is a public read', () => {
    const operation = venue.paths['/venue/public-hours']?.['get'];
    expect(operation?.['x-access']).toBe('pub');
    expect(answerOf(operation)).toEqual({ $ref: '#/components/schemas/PublicVenueHours' });
  });

  it('never carries the id or the note of a closure', () => {
    expect(schema?.additionalProperties).toBe(false);
    const closure = schema?.properties?.['closures']?.items;
    expect(closure?.additionalProperties).toBe(false);
    expect(Object.keys(closure?.properties ?? {})).toEqual(['date', 'closed_all_day', 'opens_at', 'closes_at']);
  });
});
