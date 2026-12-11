import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Schema = {
  required?: string[];
  additionalProperties?: boolean;
  enum?: string[];
  minimum?: number;
  maxItems?: number;
  $ref?: string;
  properties?: Record<string, Schema>;
  items?: Schema;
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
const start = op('/stock/counts', 'post');
const current = op('/stock/counts/current', 'get');
const lines = op('/stock/counts/{id}/lines', 'put');
const close = op('/stock/counts/{id}/close', 'post');
const answer = (operation: Operation, status: string) =>
  operation.responses[status]?.content?.['application/json']?.schema?.$ref;
const ref = (name: string) => `#/components/schemas/${name}`;

describe('inventory T142 stock counts', () => {
  it('specifies the four count routes for stock.adjust', () => {
    for (const operation of [start, current, lines, close]) {
      expect(operation['x-skeleton']).toBeUndefined();
      expect(operation['x-access']).toBe('admin:stock.adjust');
    }
  });

  it('answers every route with the count', () => {
    expect(answer(start, '201')).toBe(ref('StockCount'));
    expect(answer(current, '200')).toBe(ref('StockCount'));
    expect(answer(lines, '200')).toBe(ref('StockCount'));
    expect(answer(close, '200')).toBe(ref('StockCount'));
    expect(answer(start, '409')).toBe(ref('Error'));
    expect(answer(current, '404')).toBe(ref('Error'));
    for (const status of ['400', '404', '409', '422']) {
      expect(answer(lines, status)).toBe(ref('Error'));
      expect(answer(close, status)).toBe(ref('Error'));
    }
  });

  it('takes a batch of counted quantities and an optional skip_uncounted', () => {
    expect(lines.requestBody?.content['application/json']?.schema.$ref).toBe(ref('StockCountLinesInput'));
    expect(close.requestBody?.content['application/json']?.schema.$ref).toBe(ref('StockCountCloseInput'));
    const batch = schemas['StockCountLinesInput'] as Schema;
    expect(batch.required).toEqual(['lines']);
    expect(batch.properties?.['lines']?.maxItems).toBe(500);
    expect(batch.properties?.['lines']?.items?.required).toEqual(['stock_item_id', 'counted_milli']);
    expect(batch.properties?.['lines']?.items?.properties?.['counted_milli']?.minimum).toBe(0);
    expect(schemas['StockCountCloseInput']?.additionalProperties).toBe(false);
  });

  it('shows each line with its expected snapshot and counted quantity', () => {
    const count = schemas['StockCount'] as Schema;
    expect(count.required).toEqual([
      'id',
      'status',
      'started_at',
      'started_by',
      'closed_at',
      'closed_by',
      'lines',
    ]);
    expect(count.properties?.['status']?.enum).toEqual(['open', 'closed']);
    expect(schemas['StockCountLine']?.required).toEqual([
      'stock_item_id',
      'name',
      'unit',
      'expected_milli',
      'counted_milli',
      'delta_milli',
    ]);
  });

  it('raises the inventory contract to 0.4.0', () => {
    expect(inventory.info.version).toBe('0.4.0');
  });
});
