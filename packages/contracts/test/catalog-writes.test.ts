import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Operation = {
  operationId: string;
  'x-skeleton'?: boolean;
  responses: Record<string, { content?: { 'application/json'?: { schema?: unknown } } }>;
};
type Catalog = { paths: Record<string, Record<string, Operation>> };

const catalog = loadYaml('openapi/catalog.yaml') as unknown as Catalog;
const operations = Object.values(catalog.paths).flatMap((methods) => Object.values(methods));
const find = (operationId: string): Operation => {
  const operation = operations.find((item) => item.operationId === operationId);
  if (operation === undefined) throw new Error(`${operationId} is missing from catalog.yaml`);
  return operation;
};

const WRITES = [
  'postCategories',
  'patchCategoriesById',
  'postProducts',
  'patchProductsById',
  'putProductsByIdVariants',
  'putProductsByIdAllergens',
  'putProductsByIdPairings',
  'postProductsByIdArchive',
];

describe('catalog T101 operations', () => {
  it.each(['getMenu', 'getProductsById', ...WRITES])('%s has a response body contract and is not a skeleton', (operationId) => {
    const operation = find(operationId);
    expect(operation['x-skeleton']).toBeUndefined();
    expect(operation.responses['200']?.content?.['application/json']?.schema).toBeDefined();
  });

  it.each(WRITES)('%s declares 401 and 403 answers', (operationId) => {
    const responses = find(operationId).responses;
    expect(Object.keys(responses)).toEqual(expect.arrayContaining(['401', '403']));
  });

  it.each(WRITES.filter((operationId) => operationId !== 'postProductsByIdArchive'))(
    '%s declares a 422 answer for a body it refuses',
    (operationId) => {
      expect(Object.keys(find(operationId).responses)).toContain('422');
    },
  );
});

describe('catalog T101 menu gaps', () => {
  const parameterNames = (operationId: string) =>
    (find(operationId) as unknown as { parameters?: { name: string }[] }).parameters?.map((item) => item.name) ?? [];

  it('getMenu filters by exclude_allergens', () => {
    expect(parameterNames('getMenu')).toEqual(expect.arrayContaining(['locale', 'exclude_allergens']));
  });

  it('getProductsById answers a dish with its allergens', () => {
    const schema = find('getProductsById').responses['200']?.content?.['application/json']?.schema;
    expect(schema).toEqual({ $ref: '#/components/schemas/MenuItem' });
  });

  it('pairings allow at most 3 dishes', () => {
    const catalogYaml = loadYaml('openapi/catalog.yaml') as unknown as {
      components: { schemas: { PairingsWrite: { properties: { product_ids: { maxItems: number } } } } };
    };
    expect(catalogYaml.components.schemas.PairingsWrite.properties.product_ids.maxItems).toBe(3);
  });
});
