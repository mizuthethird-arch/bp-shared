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
  it('serves the photo of a dish to the public and never to staff only', () => {
    expect(find('getMediaById')['x-access']).toBe('pub');
  });

  it('takes the photo as the raw image, not as JSON, so it passes the 100 kB JSON limit', () => {
    const content = find('postProductsByIdMedia').requestBody?.content ?? {};
    expect(Object.keys(content)).toEqual(['image/jpeg', 'image/png', 'image/webp']);
  });

  it('answers 413 for a photo over 1 MB', () => {
    expect(find('postProductsByIdMedia').responses).toHaveProperty(['413']);
  });

  it('lets only the catalog managers upload a photo, translate a dish and set the daily features', () => {
    for (const operationId of ['postProductsByIdMedia', 'putTranslationsByEntityById', 'putDailyFeatures']) {
      expect(find(operationId)['x-access']).toBe('admin:catalog.manage');
    }
  });

  it('publishes the Hoy en la barra menu without a skeleton', () => {
    expect(find('getMenuToday')['x-access']).toBe('pub');
    expect(catalog.components.schemas['TodayMenu']?.properties).toHaveProperty(['plato_del_dia']);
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
    expect(catalog.info.version).toBe('0.5.2');
  });
});
