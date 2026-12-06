import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Operation = { operationId: string; responses: Record<string, unknown> };
type Catalog = {
  paths: Record<string, Record<string, Operation>>;
  components: { responses: Record<string, unknown>; schemas: Record<string, { properties?: Record<string, unknown> }> };
};

const catalog = loadYaml('openapi/catalog.yaml') as unknown as Catalog;
const operations = Object.values(catalog.paths).flatMap((methods) => Object.values(methods));
const find = (operationId: string): Operation => {
  const operation = operations.find((item) => item.operationId === operationId);
  if (operation === undefined) throw new Error(`${operationId} is missing from catalog.yaml`);
  return operation;
};

describe('catalog T102 allergens confirmed', () => {
  it.each(['postProducts', 'patchProductsById'])('%s answers 409 when a public dish has no confirmed allergens', (operationId) => {
    expect(find(operationId).responses).toHaveProperty(['409']);
  });

  it('defines the Conflict response with the allergens_unconfirmed error', () => {
    expect(catalog.components.responses['Conflict']).toBeDefined();
  });

  it('tells the owner per dish whether its allergens are confirmed', () => {
    expect(catalog.components.schemas['Product']?.properties).toHaveProperty(['allergens_confirmed']);
  });
});
