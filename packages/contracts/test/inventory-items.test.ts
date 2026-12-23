import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = {
  type?: string | string[];
  required?: string[];
  additionalProperties?: boolean;
  minProperties?: number;
  enum?: string[];
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  properties?: Record<string, Schema>;
  items?: Schema & { $ref?: string };
};
type Operation = {
  'x-access': string;
  'x-skeleton'?: boolean;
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
const op = (path: string, method: string) => inventory.paths[path]?.[method] as Operation;
const answer = (operation: Operation, status: string) =>
  operation.responses[status]?.content?.['application/json']?.schema?.$ref;
const body = (operation: Operation) => operation.requestBody?.content['application/json']?.schema.$ref;
const ref = (name: string) => `#/components/schemas/${name}`;

describe('inventory T140 stock items and suppliers', () => {
  const routes: [string, string, string][] = [
    ['/stock', 'get', 'admin:stock.adjust'],
    ['/stock/items', 'post', 'admin:stock.manage'],
    ['/stock/items/{id}', 'patch', 'admin:stock.manage'],
    ['/suppliers', 'get', 'admin:stock.adjust'],
    ['/suppliers', 'post', 'admin:stock.manage'],
  ];

  it.each(routes)('%s %s is specified with its access', (path, method, access) => {
    expect(op(path, method)['x-skeleton']).toBeUndefined();
    expect(op(path, method)['x-access']).toBe(access);
  });

  it('answers the stock list and one item', () => {
    expect(answer(op('/stock', 'get'), '200')).toBe(ref('StockList'));
    expect(schemas['StockList']?.properties?.['items']?.items?.$ref).toBe(ref('StockItem'));
    expect(body(op('/stock/items', 'post'))).toBe(ref('StockItemInput'));
    expect(answer(op('/stock/items', 'post'), '201')).toBe(ref('StockItem'));
    expect(body(op('/stock/items/{id}', 'patch'))).toBe(ref('StockItemPatch'));
    expect(answer(op('/stock/items/{id}', 'patch'), '200')).toBe(ref('StockItem'));
  });

  it('answers 400, 404 and 409 on the item writes', () => {
    expect(answer(op('/stock/items', 'post'), '400')).toBe(ref('Error'));
    expect(answer(op('/stock/items', 'post'), '409')).toBe(ref('Error'));
    expect(answer(op('/stock/items/{id}', 'patch'), '404')).toBe(ref('Error'));
    expect(answer(op('/stock/items/{id}', 'patch'), '409')).toBe(ref('Error'));
  });

  it('keeps the stock item exact, with quantities in thousandths of the unit', () => {
    const item = schemas['StockItem'] as Schema;
    expect(item.additionalProperties).toBe(false);
    expect(item.required).toEqual([
      'id',
      'name',
      'unit',
      'on_hand_milli',
      'min_level_milli',
      'below_min',
      'tracking',
      'supplier_id',
      'barcode',
      'used_in',
      'portions',
      'archived_at',
      'updated_at',
    ]);
    expect(item.properties?.['unit']?.enum).toEqual(['g', 'ml', 'unit']);
    expect(item.properties?.['on_hand_milli']?.type).toBe('integer');
    expect(item.properties?.['used_in']?.type).toBe('array');
  });

  it('takes a new item with a name, a unit and a minimum, and an edit of at least one field', () => {
    const input = schemas['StockItemInput'] as Schema;
    expect(input.additionalProperties).toBe(false);
    expect(input.required).toEqual(['name', 'unit', 'min_level_milli']);
    expect(input.properties?.['name']?.maxLength).toBe(80);
    expect(input.properties?.['min_level_milli']?.minimum).toBe(0);
    const patch = schemas['StockItemPatch'] as Schema;
    expect(patch.additionalProperties).toBe(false);
    expect(patch.minProperties).toBe(1);
    expect(Object.keys(patch.properties ?? {}).sort()).toEqual(
      ['archived', 'barcode', 'min_level_milli', 'name', 'supplier_id', 'tracking', 'unit'].sort(),
    );
  });

  it('answers suppliers as a list and one supplier', () => {
    expect(answer(op('/suppliers', 'get'), '200')).toBe(ref('SupplierList'));
    expect(body(op('/suppliers', 'post'))).toBe(ref('SupplierInput'));
    expect(answer(op('/suppliers', 'post'), '201')).toBe(ref('Supplier'));
    expect(answer(op('/suppliers', 'post'), '409')).toBe(ref('Error'));
    const supplier = schemas['Supplier'] as Schema;
    expect(supplier.additionalProperties).toBe(false);
    expect(supplier.required).toEqual(['id', 'name', 'phone', 'email', 'notes', 'created_at']);
    const input = schemas['SupplierInput'] as Schema;
    expect(input.required).toEqual(['name']);
    expect(input.properties?.['notes']?.maxLength).toBe(500);
  });

});

describe('inventory T143 recipes', () => {
  it('reads and replaces a recipe with stock.manage', () => {
    for (const method of ['get', 'put']) {
      const operation = op('/products/{id}/recipe', method);
      expect(operation['x-access']).toBe('admin:stock.manage');
      expect(operation['x-skeleton']).toBeUndefined();
      expect(answer(operation, '200')).toBe(ref('Recipe'));
      expect(answer(operation, '404')).toBe(ref('Error'));
    }
    const put = op('/products/{id}/recipe', 'put');
    expect(body(put)).toBe(ref('RecipeInput'));
    expect(answer(put, '400')).toBe(ref('Error'));
    expect(answer(put, '422')).toBe(ref('Error'));
  });

  it('takes the dish name and up to 50 lines in thousandths', () => {
    const input = schemas['RecipeInput'] as Schema;
    expect(input.additionalProperties).toBe(false);
    expect(input.required).toEqual(['product_name', 'lines']);
    const line = input.properties?.['lines']?.items as Schema;
    expect(line.required).toEqual(['variant_id', 'stock_item_id', 'quantity_milli']);
    expect(line.properties?.['quantity_milli']?.minimum).toBe(1);
  });

  it('answers each line with the item name and unit', () => {
    const line = schemas['RecipeLine'] as Schema;
    expect(line.additionalProperties).toBe(false);
    expect(line.required).toEqual(['variant_id', 'stock_item_id', 'name', 'unit', 'quantity_milli']);
  });
});

describe('inventory T144 shopping list', () => {
  it('raises the inventory contract to 0.7.0', () => {
    expect(inventory.info.version).toBe('0.9.0');
  });

  it('reads and ticks the list with stock.adjust and shares it with stock.manage', () => {
    const list = op('/shopping-list', 'get');
    expect(list['x-access']).toBe('admin:stock.adjust');
    expect(list['x-skeleton']).toBeUndefined();
    expect(answer(list, '200')).toBe(ref('ShoppingList'));

    const patch = op('/shopping-list/items/{id}', 'patch');
    expect(patch['x-access']).toBe('admin:stock.adjust');
    expect(patch['x-skeleton']).toBeUndefined();
    expect(body(patch)).toBe(ref('ShoppingListLinePatch'));
    expect(answer(patch, '200')).toBe(ref('ShoppingListLine'));
    expect(answer(patch, '400')).toBe(ref('Error'));
    expect(answer(patch, '404')).toBe(ref('Error'));

    const share = op('/shopping-list/share', 'post');
    expect(share['x-access']).toBe('admin:stock.manage');
    expect(share['x-skeleton']).toBeUndefined();
    expect(answer(share, '201')).toBe(ref('ShoppingListShare'));
    expect(answer(share, '502')).toBe(ref('Error'));
  });

  it('opens a shared list without sign-in, read only', () => {
    const shared = op('/share/{token}', 'get');
    expect(shared['x-access']).toBe('pub');
    expect(shared['x-skeleton']).toBeUndefined();
    expect(answer(shared, '200')).toBe(ref('SharedShoppingList'));
    expect(answer(shared, '404')).toBe(ref('Error'));
    expect(answer(shared, '410')).toBe(ref('Error'));
  });

  it('describes each line in thousandths with its bought tick', () => {
    const line = schemas['ShoppingListLine'] as Schema;
    expect(line.additionalProperties).toBe(false);
    expect(line.required).toEqual([
      'stock_item_id',
      'name',
      'unit',
      'on_hand_milli',
      'min_level_milli',
      'quantity_milli',
      'bought',
      'supplier_id',
      'supplier_name',
    ]);
    const patch = schemas['ShoppingListLinePatch'] as Schema;
    expect(patch.additionalProperties).toBe(false);
    expect(patch.minProperties).toBe(1);
    expect(patch.properties?.['quantity_milli']?.minimum).toBe(1);
  });

  it('shows the shared list without stock levels', () => {
    const line = (schemas['SharedShoppingList'] as Schema).properties?.['lines']?.items as Schema;
    expect(line.additionalProperties).toBe(false);
    expect(line.required).toEqual(['name', 'unit', 'quantity_milli', 'bought', 'supplier_name']);
  });
});
