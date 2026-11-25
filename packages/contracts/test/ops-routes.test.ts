import { describe, expect, it } from 'vitest';
import { loadYaml } from './specs.js';

type Operation = { 'x-access': string; 'x-skeleton'?: boolean; responses: Record<string, unknown> };
type Spec = { paths: Record<string, Record<string, Operation>>; components: { schemas: Record<string, unknown> } };

const spec = loadYaml('openapi/ops.yaml') as unknown as Spec;

describe('T035 ops routes', () => {
  it.each([
    ['/feature-flags', 'get', 'auth', '200'],
    ['/ops/exports', 'post', 'sys', '201'],
    ['/ops/exports/{id}', 'get', 'admin:reports.view', '200'],
    ['/share-links', 'post', 'admin:stock.manage', '201'],
    ['/share-links/{token}', 'get', 'pub', '200'],
  ])('%s %s is specified with access %s', (path, method, access, ok) => {
    const operation = spec.paths[path]?.[method];
    expect(operation?.['x-access']).toBe(access);
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(operation?.responses[ok]).toBeDefined();
  });

  it('answers 410 on an expired share link and 404 on an unknown export', () => {
    expect(spec.paths['/share-links/{token}']?.get?.responses['410']).toBeDefined();
    expect(spec.paths['/ops/exports/{id}']?.get?.responses['404']).toBeDefined();
  });

  it('describes the bodies', () => {
    for (const name of ['FeatureFlag', 'Export', 'ExportRequest', 'ShareLinkRequest', 'ShareLink', 'SharedRef']) {
      expect(spec.components.schemas[name]).toBeDefined();
    }
  });
});
