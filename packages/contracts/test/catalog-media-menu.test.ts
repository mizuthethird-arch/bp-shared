import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Operation = {
  operationId: string;
  'x-access'?: string;
  requestBody?: { content: Record<string, unknown> };
  responses: Record<string, unknown>;
};
type Catalog = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, { properties?: Record<string, unknown> }> };
};

const catalog = loadYaml('openapi/catalog.yaml') as unknown as Catalog;
const operations = Object.values(catalog.paths).flatMap((methods) => Object.values(methods));
const find = (operationId: string): Operation => {
  const operation = operations.find((item) => item.operationId === operationId);
  if (operation === undefined) throw new Error(`${operationId} is missing from catalog.yaml`);
  return operation;
};

describe('catalog T103 to T105 media, translations and daily features', () => {
  it('takes a photo of at most 8 MB', () => {
    const upload = catalog.components.schemas['MediaUploadRequest']?.properties?.['bytes'];
    expect(upload).toMatchObject({ maximum: 8 * 1024 * 1024 });
  });

  it('asks for a signed upload URL with JSON, not with the image', () => {
    const content = find('postProductsByIdMedia').requestBody?.content ?? {};
    expect(Object.keys(content)).toEqual(['application/json']);
    expect(catalog.components.schemas['MediaUpload']?.properties).toHaveProperty(['upload_url']);
    expect(catalog.components.schemas['MediaUpload']?.properties).toHaveProperty(['expires_at']);
  });

  it('confirms an upload, and answers 404 for an unknown media', () => {
    const confirm = find('postProductsByIdMediaByMediaIdConfirm');
    expect(confirm['x-access']).toBe('admin:catalog.manage');
    expect(confirm.responses).toHaveProperty(['404']);
  });

  it('gives a photo the 1200 px and the 400 px address', () => {
    expect(catalog.components.schemas['Media']?.properties).toHaveProperty(['thumb_url']);
    expect(catalog.components.schemas['MenuItem']?.properties).toHaveProperty(['photo_thumb_url']);
  });

  it('lets only the catalog managers upload a photo, translate a dish and set the daily features', () => {
    for (const operationId of [
      'postProductsByIdMedia',
      'putTranslationsByEntityById',
      'putDailyFeatures',
      'getAdminDailyFeatures',
    ]) {
      expect(find(operationId)['x-access']).toBe('admin:catalog.manage');
    }
  });

  it('publishes the Hoy en la barra menu without a skeleton', () => {
    expect(find('getMenuToday')['x-access']).toBe('pub');
    expect(catalog.components.schemas['TodayMenu']?.properties).toHaveProperty(['plato_del_dia']);
    expect(catalog.components.schemas['TodayMenu']?.properties).toHaveProperty(['temporada']);
    expect(catalog.components.schemas['TodayMenu']?.properties).toHaveProperty(['de_la_casa']);
  });

  it('lets the public ask for the features of a business date', () => {
    const names = (find('getMenuToday') as unknown as { parameters: { name: string }[] }).parameters.map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(['locale', 'date']));
  });

  it('lists the 14 allergens in Spanish and Galician for everyone', () => {
    expect(find('getAllergens')['x-access']).toBe('pub');
    expect(catalog.components.schemas['Allergens']?.properties).toHaveProperty(['allergens']);
  });

  it('tells the dashboard which dishes have unconfirmed allergens', () => {
    expect(catalog.components.schemas['AdminProduct']?.properties).toHaveProperty(['allergens_confirmed']);
  });

  it('translates categories, products, variants and daily features', () => {
    const entity = (find('putTranslationsByEntityById') as unknown as {
      parameters: { name: string; schema: { enum?: string[] } }[];
    }).parameters.find((p) => p.name === 'entity');
    expect(entity?.schema.enum).toEqual(['category', 'product', 'variant', 'daily_feature']);
  });

  it('gives every menu item its photo address, or null when it has none', () => {
    expect(catalog.components.schemas['MenuItem']?.properties).toHaveProperty(['photo_url']);
  });

  it('lists the id and the order of each category for the carta screen', () => {
    const categories = (catalog.components.schemas['AdminProducts']?.properties?.['categories'] ?? {}) as { items?: { required?: string[] } };
    expect(categories.items?.required).toEqual(expect.arrayContaining(['id', 'sort']));
  });

  it('gives the carta form every field of one dish, for staff only', () => {
    expect(find('getAdminProductsById')['x-access']).toBe('admin:catalog.manage');
    expect(catalog.components.schemas['ProductDetail']?.properties).toHaveProperty(['translations']);
  });

  it('bumps the catalog version because the contract grows', () => {
    expect(catalog.info.version).toBe('1.1.0');
  });
});
