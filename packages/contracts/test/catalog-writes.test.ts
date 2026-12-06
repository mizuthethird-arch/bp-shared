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
  it.each(['getMenu', ...WRITES])('%s has a response body contract and is not a skeleton', (operationId) => {
    const operation = find(operationId);
    expect(operation['x-skeleton']).toBeUndefined();
    expect(operation.responses['200']?.content?.['application/json']?.schema).toBeDefined();
  });

  it.each(WRITES)('%s declares 401, 403 and 422 answers', (operationId) => {
    const responses = find(operationId).responses;
    expect(Object.keys(responses)).toEqual(expect.arrayContaining(['200', '401', '403', '422']));
  });
});
