import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/generated/events.js';
import { loadYaml } from './specs.js';

type Schema = {
  $ref?: string;
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, Schema & { type?: string | string[]; enum?: unknown[]; maximum?: number; pattern?: string }>;
};
type Operation = {
  'x-access': string;
  'x-skeleton'?: boolean;
  parameters?: { $ref?: string }[];
  responses: Record<string, { content?: Record<string, { schema?: Schema }> }>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const load = (service: string) => loadYaml(`openapi/${service}.yaml`) as unknown as Spec;
const schemasOf = (service: string) => load(service).components.schemas;

const catalogManage = 'admin:catalog.manage';
const contentManage = 'admin:content.manage';
const procurementManage = 'admin:procurement.manage';
const stockAdjust = 'admin:stock.adjust';
const reportsView = 'admin:reports.view';

describe('the routes of forecasts, drafts, margins and purchasing', () => {
  it.each([
    ['intel', 'post', '/ai/drafts', catalogManage, 'AiDraft'],
    ['intel', 'post', '/ai/drafts/{id}/accept', catalogManage, 'AiDraft'],
    ['intel', 'get', '/ai/drafts', catalogManage, 'AiDraftList'],
    ['intel', 'post', '/ai/drafts/{id}/reject', catalogManage, 'AiDraft'],
    ['intel', 'get', '/forecast', reportsView, 'DemandForecast'],
    ['intel', 'post', '/forecast/recalculate', reportsView, 'DemandForecast'],
    ['intel', 'get', '/fixture-feeds', contentManage, 'FixtureFeeds'],
    ['intel', 'put', '/fixture-feeds', contentManage, 'FixtureFeeds'],
    ['intel', 'post', '/internal/jobs/weather-sync', 'sys', 'WeatherSyncRun'],
    ['intel', 'post', '/internal/jobs/forecast', 'sys', 'ForecastRun'],
    ['procurement', 'get', '/supplier-prices', procurementManage, 'SupplierPriceList'],
    ['procurement', 'put', '/supplier-prices/{stockItemId}', procurementManage, 'SupplierPrice'],
    ['procurement', 'get', '/purchase-orders', stockAdjust, 'PurchaseOrderList'],
    ['procurement', 'post', '/purchase-orders', procurementManage, 'PurchaseOrder'],
    ['procurement', 'post', '/purchase-orders/{id}/send', procurementManage, 'PurchaseOrder'],
    ['procurement', 'post', '/purchase-orders/{id}/receive', stockAdjust, 'PurchaseOrder'],
    ['procurement', 'get', '/supplier-invoices', procurementManage, 'SupplierInvoiceList'],
    ['procurement', 'post', '/supplier-invoices', procurementManage, 'SupplierInvoiceUpload'],
    ['procurement', 'get', '/supplier-invoices/{id}', procurementManage, 'SupplierInvoice'],
    ['procurement', 'post', '/supplier-invoices/{id}/read', procurementManage, 'SupplierInvoice'],
    ['procurement', 'post', '/supplier-invoices/{id}/confirm', procurementManage, 'SupplierInvoice'],
    ['procurement', 'post', '/supplier-invoices/{id}/reject', procurementManage, 'SupplierInvoice'],
    ['procurement', 'post', '/internal/jobs/cost-refresh', 'sys', 'CostRefreshRun'],
    ['reports', 'get', '/reports/margins', reportsView, 'Margins'],
    ['reports', 'get', '/reports/forecast', reportsView, 'Forecast'],
    ['reports', 'get', '/internal/item-sales', 'sys', 'ItemSales'],
    ['inventory', 'post', '/stock/lookup-barcode', stockAdjust, 'StockItem'],
    ['inventory', 'get', '/internal/recipes', 'sys', 'InternalRecipes'],
    ['inventory', 'get', '/internal/stock-items', 'sys', 'InternalStockItems'],
    ['content', 'post', '/internal/event-drafts', 'sys', 'EventDraft'],
    ['notify', 'post', '/internal/messages', 'sys', 'MessageSent'],
    ['ops', 'get', '/internal/feature-flags', 'sys', 'FeatureFlags'],
  ])('%s %s %s is for %s and answers %s', (service, method, path, access, schema) => {
    const operation = load(service).paths[path]?.[method];
    expect(operation?.['x-access']).toBe(access);
    expect(operation?.['x-skeleton']).toBeUndefined();
    const answer = operation?.responses['200'] ?? operation?.responses['201'];
    expect(answer?.content?.['application/json']?.schema).toEqual({ $ref: `#/components/schemas/${schema}` });
    expect(schemasOf(service)[schema]?.additionalProperties).toBe(false);
  });

  it('writes a description in the menu without a body in the answer', () => {
    const operation = load('catalog').paths['/internal/products/{id}/description']?.['put'];
    expect(operation?.['x-access']).toBe('sys');
    expect(Object.keys(operation?.responses ?? {})).toEqual(['204', '401', '403', '404', '422']);
  });

  it.each(['/purchase-orders', '/purchase-orders/{id}/receive'])('needs an Idempotency-Key on %s', (path) => {
    expect(load('procurement').paths[path]?.['post']?.parameters?.[0]).toEqual({
      $ref: '#/components/parameters/IdempotencyKey',
    });
  });

  it('takes photos and PDF invoices of up to 8 MB', () => {
    const upload = schemasOf('procurement')['SupplierInvoiceUploadInput']?.properties;
    expect(upload?.['content_type']?.enum).toEqual(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
    expect(upload?.['bytes']?.maximum).toBe(8388608);
  });

  it.each([
    ['96385074', true],
    ['036000291452', true],
    ['8410000000009', true],
    ['841000000000', true],
    ['123456789', false],
    ['84100000000a9', false],
  ])('takes %s as a barcode: %s', (barcode, isValid) => {
    const pattern = schemasOf('inventory')['BarcodeLookup']?.properties?.['barcode']?.pattern;
    expect(new RegExp(String(pattern)).test(barcode)).toBe(isValid);
  });

  it.each([
    ['intel', 'AiDraft', 'status', ['draft', 'accepted', 'rejected']],
    ['intel', 'AiDraftTone', '', ['friendly', 'formal']],
    ['procurement', 'SupplierInvoice', 'status', ['draft', 'confirmed', 'rejected']],
  ])('%s: %s %s can be %j', (service, name, property, values) => {
    const schema = schemasOf(service)[name] as { enum?: unknown[] } & Schema;
    expect((property ? schema.properties?.[property] : schema)?.enum).toEqual(values);
  });

  it('keeps the old body of the followed teams valid', () => {
    expect(schemasOf('intel')['FixtureFeedsInput']?.required).toEqual(['teams']);
  });

  it('releases every changed contract one minor version up', () => {
    const versions = ['intel', 'procurement', 'reports', 'inventory', 'content', 'catalog', 'notify', 'ops'].map(
      (service) => load(service).info.version,
    );
    expect(versions).toEqual(['0.3.0', '0.3.0', '0.4.0', '0.9.0', '0.6.0', '1.5.0', '0.6.0', '0.3.0']);
  });
});

describe('the events of forecasts, margins and purchasing', () => {
  const envelope = (type: string, producer: string, data: unknown) => ({
    id: randomUUID(),
    type,
    producer,
    data,
    occurred_at: '2026-12-23T05:00:00.000Z',
    venue_id: 'venue',
  });
  const forecast = {
    day: '2026-12-24',
    weather: { rain_probability: 80, temp_min_c: 7, temp_max_c: 13 },
    matches: ['Celta - Deportivo'],
    items: [{ variant_id: 'v1', name: 'Pulpo', qty: 12 }],
  };
  const cost = { variant_id: 'v1', name: 'Pulpo', price_cents: 1650, vat_rate_bp: 1000, cost_cents: 420, on_menu: true };
  const goods = { po_id: 'p1', po_number: 1, staff_id: 's1', staff_name: 'Sabela' };

  it.each([
    ['a forecast with weather', forecast, true],
    ['a forecast without weather', { ...forecast, weather: null }, true],
    ['a dish sold zero times', { ...forecast, items: [{ variant_id: 'v1', name: 'Pulpo', qty: 0 }] }, false],
  ])('takes %s: %s', (_name, data, isValid) => {
    expect(eventSchemas['forecast.updated'].safeParse(envelope('forecast.updated', 'intel', data)).success).toBe(isValid);
  });

  it.each([
    ['a cost', cost, true],
    ['a dish without a recipe', { ...cost, cost_cents: null }, true],
    ['a negative cost', { ...cost, cost_cents: -1 }, false],
  ])('takes %s: %s', (_name, data, isValid) => {
    const event = envelope('cost.snapshot_updated', 'procurement', data);
    expect(eventSchemas['cost.snapshot_updated'].safeParse(event).success).toBe(isValid);
  });

  it.each([
    ['a received line', [{ stock_item_id: 'i1', quantity_milli: 1000 }], true],
    ['no lines', [], false],
    ['nothing received', [{ stock_item_id: 'i1', quantity_milli: 0 }], false],
  ])('takes %s: %s', (_name, lines, isValid) => {
    const event = envelope('goods.received', 'procurement', { ...goods, lines });
    expect(eventSchemas['goods.received'].safeParse(event).success).toBe(isValid);
  });

  it('names the dish of a changed recipe', () => {
    const event = envelope('recipe.updated', 'inventory', { product_id: 'p1' });
    expect(eventSchemas['recipe.updated'].safeParse(event).success).toBe(true);
  });
});
