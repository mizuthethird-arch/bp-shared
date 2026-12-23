import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contractsDir, loadYaml } from './specs.js';

type Schema = {
  $ref?: string;
  type?: string;
  required?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
};
type Spec = { info: { version: string }; components: { schemas: Record<string, Schema> } };

const catalog = loadYaml('openapi/catalog.yaml') as unknown as Spec;
const pkg = JSON.parse(readFileSync(join(contractsDir, 'package.json'), 'utf8')) as { version: string };

const { MenuItem, MenuBundle } = catalog.components.schemas;
const bundleOption = MenuBundle?.properties?.['courses']?.items?.properties?.['options']?.items;

describe('T235 versions', () => {
  it('releases contracts 0.72.0 with catalog 1.3.0', () => {
    expect(pkg.version).toBe('0.72.0');
    expect(catalog.info.version).toBe('1.3.0');
  });
});

describe('T235 allergens_confirmed on the public menu', () => {
  it.each([
    ['a dish', MenuItem],
    ['an option of a combo', bundleOption],
  ])('%s always says whether its allergens are confirmed', (_name, schema) => {
    expect(schema?.required).toContain('allergens_confirmed');
    expect(schema?.properties?.['allergens_confirmed']?.type).toBe('boolean');
  });
});
