import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = {
  required?: string[];
  additionalProperties?: boolean;
  enum?: string[];
  minimum?: number;
  maxLength?: number;
  $ref?: string;
  properties?: Record<string, Schema>;
  items?: Schema;
};
type Operation = {
  'x-access': string;
  'x-skeleton'?: boolean;
  parameters?: { $ref?: string; name?: string; in?: string }[];
  requestBody?: { content: Record<string, { schema: { $ref?: string } }> };
  responses: Record<string, { content?: Record<string, { schema?: { $ref?: string } }> }>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const inventory = loadYaml('openapi/inventory.yaml') as unknown as Spec;
const schemas = inventory.components.schemas;
const post = inventory.paths['/stock/movements']?.['post'] as Operation;
const get = inventory.paths['/stock/movements']?.['get'] as Operation;
const answer = (operation: Operation, status: string) =>
  operation.responses[status]?.content?.['application/json']?.schema?.$ref;
const ref = (name: string) => `#/components/schemas/${name}`;

describe('inventory T141 stock movements', () => {
  it('specifies both routes for stock.adjust', () => {
    for (const operation of [post, get]) {
      expect(operation['x-skeleton']).toBeUndefined();
      expect(operation['x-access']).toBe('admin:stock.adjust');
    }
  });

  it('records one movement idempotently and answers it with the item', () => {
    expect(post.parameters).toContainEqual({ $ref: '#/components/parameters/IdempotencyKey' });
    expect(post.requestBody?.content['application/json']?.schema.$ref).toBe(ref('StockMovementInput'));
    expect(answer(post, '201')).toBe(ref('StockMovementResult'));
    for (const status of ['400', '404', '409']) expect(answer(post, status)).toBe(ref('Error'));
    expect(schemas['StockMovementResult']?.required).toEqual(['movement', 'item']);
    expect(schemas['StockMovementResult']?.properties?.['item']?.$ref).toBe(ref('StockItem'));
  });

  it('takes an item, a kind, a quantity and an optional note', () => {
    const input = schemas['StockMovementInput'] as Schema;
    expect(input.additionalProperties).toBe(false);
    expect(input.required).toEqual(['stock_item_id', 'kind', 'quantity_milli']);
    expect(input.properties?.['quantity_milli']?.minimum).toBe(0);
    expect(input.properties?.['note']?.maxLength).toBe(200);
    expect(schemas['StockMovementKind']?.enum).toEqual(['in', 'waste', 'count']);
  });

  it('describes a movement with its change and the level after it', () => {
    const movement = schemas['StockMovement'] as Schema;
    expect(movement.additionalProperties).toBe(false);
    expect(movement.required).toEqual([
      'id',
      'stock_item_id',
      'kind',
      'delta_milli',
      'on_hand_after_milli',
      'note',
      'staff_id',
      'staff_name',
      'created_at',
    ]);
  });

  it('lists movements newest first with filters and a cursor', () => {
    const names = (get.parameters ?? []).map((parameter) => parameter.name);
    expect(names).toEqual(['stock_item_id', 'kind', 'from', 'to', 'cursor']);
    expect(answer(get, '200')).toBe(ref('StockMovementPage'));
    expect(answer(get, '400')).toBe(ref('Error'));
    const page = schemas['StockMovementPage'] as Schema;
    expect(page.required).toEqual(['movements', 'next_cursor']);
    expect(page.properties?.['movements']?.items?.$ref).toBe(ref('StockMovement'));
  });

  it('raises the inventory contract to 0.3.0', () => {
    expect(inventory.info.version).toBe('0.3.0');
  });
});
