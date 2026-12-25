import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';
import { contractsDir, loadYaml } from './specs.js';

type Schema = {
  $ref?: string;
  type?: string | string[];
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, Schema>;
  items?: Schema;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  default?: unknown;
};
type Content = { description?: string; content?: Record<string, { schema?: Schema }> };
type Operation = {
  operationId: string;
  'x-access': string;
  'x-skeleton'?: boolean;
  parameters?: { name?: string; in?: string; required?: boolean }[];
  requestBody?: Content;
  responses: Record<string, Content>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

const catalog = loadYaml('openapi/catalog.yaml') as unknown as Spec;
const ordering = loadYaml('openapi/ordering.yaml') as unknown as Spec;
const hardware = loadYaml('openapi/hardware.yaml') as unknown as Spec;
const pkg = JSON.parse(readFileSync(join(contractsDir, 'package.json'), 'utf8')) as { version: string };

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const find = (spec: Spec, operationId: string): Operation => {
  const operation = Object.values(spec.paths)
    .flatMap((methods) => Object.values(methods))
    .find((item) => item.operationId === operationId);
  if (operation === undefined) throw new Error(`${operationId} is missing`);
  return operation;
};

const resolve = (spec: Spec, schema: Schema | undefined): Schema => {
  if (schema === undefined) throw new Error('the schema is missing');
  if (schema.$ref === undefined) return schema;
  return resolve(spec, spec.components.schemas[schema.$ref.split('/').at(-1) ?? '']);
};

/** The schema at a path such as `BundleWrite.courses.options`; a list stands for its items. */
const at = (spec: Spec, path: string): Schema => {
  const [name = '', ...fields] = path.split('.');
  return fields.reduce(
    (parent, field) => {
      const object = parent.type === 'array' ? resolve(spec, parent.items) : parent;
      return resolve(spec, object.properties?.[field]);
    },
    resolve(spec, ref(name)),
  );
};

/** Like `at`, and for a list the schema of its items. */
const itemAt = (spec: Spec, path: string): Schema => {
  const schema = at(spec, path);
  return schema.type === 'array' ? resolve(spec, schema.items) : schema;
};

const sorted = (names: string[] = []) => [...names].sort();
const jsonOf = (content?: Content) => content?.content?.['application/json']?.schema;

describe('T234 versions', () => {
  it('releases contracts 0.84.0 with catalog, ordering and hardware one minor version up', () => {
    expect(pkg.version).toBe('0.84.0');
    expect(catalog.info.version).toBe('1.6.0');
    expect(ordering.info.version).toBe('0.17.0');
    expect(hardware.info.version).toBe('0.4.0');
  });
});

describe('T234 catalog operations', () => {
  it.each([
    [
      '/products/{id}/modifiers',
      'put',
      'putProductsByIdModifiers',
      'ModifierGroupsSet',
      ['200', '401', '403', '404', '422'],
    ],
    ['/admin/modifier-groups', 'get', 'getAdminModifierGroups', 'AdminModifierGroups', ['200', '401', '403']],
    ['/bundles', 'post', 'postBundles', 'Bundle', ['200', '401', '403', '422']],
    ['/bundles/{id}', 'put', 'putBundlesById', 'Bundle', ['200', '401', '403', '404', '422']],
    ['/admin/bundles', 'get', 'getAdminBundles', 'AdminBundles', ['200', '401', '403']],
  ])('%s %s is %s, for catalog.manage, and answers a %s', (path, method, operationId, answer, codes) => {
    const operation = catalog.paths[path]?.[method];
    expect(operation?.operationId).toBe(operationId);
    expect(operation?.['x-access']).toBe('admin:catalog.manage');
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(sorted(Object.keys(operation?.responses ?? {}))).toEqual(codes);
    expect(jsonOf(operation?.responses['200'])).toEqual(ref(answer));
  });

  it.each([
    ['putProductsByIdModifiers', 'ModifierGroupsWrite'],
    ['postBundles', 'BundleWrite'],
    ['putBundlesById', 'BundleWrite'],
  ])('%s takes a %s', (operationId, body) => {
    expect(jsonOf(find(catalog, operationId).requestBody)).toEqual(ref(body));
  });

  it.each(['putProductsByIdModifiers', 'putBundlesById'])('%s takes the id from the path', (operationId) => {
    expect(find(catalog, operationId).parameters).toContainEqual(
      expect.objectContaining({ name: 'id', in: 'path', required: true }),
    );
  });
});

describe('T234 catalog schemas', () => {
  it.each([
    ['Modifier', ['id', 'name', 'price_delta_cents']],
    ['ModifierGroup', ['id', 'max_choices', 'min_choices', 'modifiers', 'name']],
    ['ModifierGroupsSet', ['groups', 'id']],
    ['ModifierGroupsWrite', ['groups']],
    ['ModifierGroupsWrite.groups', ['max_choices', 'min_choices', 'modifiers', 'name']],
    ['ModifierGroupsWrite.groups.modifiers', ['name', 'price_delta_cents']],
    ['AdminModifierGroups', ['groups']],
    ['AdminModifierGroups.groups', ['id', 'max_choices', 'min_choices', 'modifiers', 'name', 'products']],
    ['AdminModifierGroups.groups.products', ['id', 'name']],
    ['BundleWrite.courses', ['name', 'options']],
    ['BundleWrite.courses.options', ['price_delta_cents', 'variant_id']],
    ['Bundle', ['courses', 'days', 'description', 'ends_at', 'id', 'is_active', 'name', 'price_cents', 'starts_at']],
    ['Bundle.courses.options', ['id', 'name', 'price_delta_cents', 'variant_id']],
    ['AdminBundles', ['bundles']],
    ['MenuBundle', ['courses', 'days', 'description', 'ends_at', 'id', 'name', 'price_cents', 'starts_at']],
    ['MenuBundle.courses.options', ['allergens', 'allergens_confirmed', 'id', 'is_available', 'name', 'price_delta_cents', 'variant_id']],
  ])('%s requires %j', (path, required) => {
    expect(sorted(itemAt(catalog, path).required)).toEqual(required);
  });

  it('BundleWrite needs everything but the description and is_active, which is true by default', () => {
    expect(sorted(at(catalog, 'BundleWrite').required)).toEqual([
      'courses',
      'days',
      'ends_at',
      'name',
      'price_cents',
      'starts_at',
    ]);
    expect(at(catalog, 'BundleWrite.is_active').default).toBe(true);
    expect(at(catalog, 'BundleWrite.description').type).toEqual(['string', 'null']);
  });

  it.each([
    'ModifierGroupsWrite',
    'ModifierGroupsWrite.groups',
    'ModifierGroupsWrite.groups.modifiers',
    'BundleWrite',
    'BundleWrite.courses',
    'BundleWrite.courses.options',
  ])('%s refuses fields it does not know', (path) => {
    expect(itemAt(catalog, path).additionalProperties).toBe(false);
  });

  it.each([
    ['ModifierGroupsWrite.groups', { maxItems: 10 }],
    ['ModifierGroupsWrite.groups.name', { minLength: 1, maxLength: 40 }],
    ['ModifierGroupsWrite.groups.min_choices', { type: 'integer', minimum: 0, maximum: 10 }],
    ['ModifierGroupsWrite.groups.max_choices', { type: 'integer', minimum: 1, maximum: 10 }],
    ['ModifierGroupsWrite.groups.modifiers', { minItems: 1, maxItems: 20 }],
    ['ModifierGroupsWrite.groups.modifiers.name', { minLength: 1, maxLength: 40 }],
    ['ModifierGroupsWrite.groups.modifiers.price_delta_cents', { type: 'integer', minimum: 0, maximum: 100000 }],
    ['BundleWrite.name', { minLength: 1, maxLength: 80 }],
    ['BundleWrite.description', { maxLength: 500 }],
    ['BundleWrite.price_cents', { type: 'integer', minimum: 1, maximum: 1000000 }],
    ['BundleWrite.days', { minItems: 1, maxItems: 7, uniqueItems: true }],
    ['BundleWrite.courses', { minItems: 1, maxItems: 8 }],
    ['BundleWrite.courses.name', { minLength: 1, maxLength: 40 }],
    ['BundleWrite.courses.options', { minItems: 1, maxItems: 20 }],
    ['BundleWrite.courses.options.price_delta_cents', { type: 'integer', minimum: 0, maximum: 100000 }],
  ])('%s has the limits %j', (path, limits) => {
    expect(at(catalog, path)).toMatchObject(limits);
  });

  it('counts the days of a bundle from 1, Monday, to 7, Sunday', () => {
    expect(itemAt(catalog, 'BundleWrite.days')).toMatchObject({ type: 'integer', minimum: 1, maximum: 7 });
  });

  it('puts the modifier groups on every dish and the bundles on the menu', () => {
    expect(at(catalog, 'MenuItem').required).toContain('modifier_groups');
    expect(at(catalog, 'MenuItem.modifier_groups').items).toEqual(ref('MenuModifierGroup'));
    expect(sorted(at(catalog, 'Menu').required)).toEqual(['bundles', 'categories']);
    expect(at(catalog, 'Menu.bundles').items).toEqual(ref('MenuBundle'));
    expect(at(catalog, 'MenuBundle.courses.options.allergens').items).toEqual(ref('MenuAllergen'));
  });
});

describe('T234 admin dish detail', () => {
  it('always gives the modifier groups of the dish', () => {
    expect(at(catalog, 'ProductDetail').required).toContain('modifier_groups');
    expect(at(catalog, 'ProductDetail.modifier_groups')).toMatchObject({ type: 'array', items: ref('ModifierGroup') });
  });
});

describe('T234 ordering schemas', () => {
  it.each(['CartLine', 'TicketLineInput'])('%s can name the chosen modifiers by id', (name) => {
    expect(at(ordering, name).required).not.toContain('modifiers');
    expect(at(ordering, `${name}.modifiers`)).toMatchObject({ type: 'array', maxItems: 50, uniqueItems: true });
    expect(itemAt(ordering, `${name}.modifiers`)).toMatchObject({ type: 'string', maxLength: 36 });
  });

  it.each(['CartLine', 'TicketLineInput'])('%s takes no price or name from the client', (name) => {
    expect(at(ordering, name).additionalProperties).toBe(false);
    expect(sorted(Object.keys(at(ordering, name).properties ?? {}))).toEqual([
      'modifiers',
      'note',
      'qty',
      'variant_id',
    ]);
  });

  it('LineModifier says what was chosen and what it cost', () => {
    expect(sorted(at(ordering, 'LineModifier').required)).toEqual(['group_name', 'id', 'name', 'price_delta_cents']);
  });

  it.each(['QuoteLine', 'TicketLine', 'ConsoleLine'])('%s always carries its modifiers', (name) => {
    expect(at(ordering, name).required).toContain('modifiers');
    expect(at(ordering, `${name}.modifiers`).items).toEqual(ref('LineModifier'));
  });

  it('a repeated line can be dropped because its modifiers changed', () => {
    expect(at(ordering, 'DroppedLine.reason').enum).toEqual(['archived', 'sold_out', 'modifiers_changed']);
  });

  it.each(['postOrdersQuote', 'postOrders', 'postQrByTokenOrders', 'postOrdersByIdItems'])(
    '%s documents the refusals of modifiers and bundles',
    (operationId) => {
      const description = find(ordering, operationId).responses['409']?.description;
      for (const code of ['modifier_unavailable', 'modifier_choices', 'bundle_not_served']) {
        expect(description).toContain(code);
      }
    },
  );
});

describe('T234 kitchen ticket', () => {
  const itemsSent = (item: object) =>
    eventSchemas['order.items_sent'].safeParse({
      id: '0b8f9d4e-5a52-4f0e-9c52-0f4f5f0a1b2c',
      type: 'order.items_sent',
      occurred_at: '2026-12-22T12:00:00.000Z',
      producer: 'ordering',
      venue_id: 'bar-praza',
      data: {
        order_id: 'o1',
        item_ids: ['i1'],
        station: 'kitchen',
        ticket: {
          number: '12',
          channel: 'table',
          table_label: '4',
          items: [{ id: 'i1', name: 'Pulpo á feira', qty: 2, note: null, ...item }],
        },
      },
    }).success;

  it.each([[{}], [{ modifiers: [] }], [{ modifiers: ['Sin pimentón', 'Extra de aceite'] }]])(
    'order.items_sent accepts a ticket line with %j',
    (item) => {
      expect(itemsSent(item)).toBe(true);
    },
  );

  it.each([[{ modifiers: [1] }], [{ modifiers: 'Sin pimentón' }], [{ modifiers: [{ name: 'Sin pimentón' }] }]])(
    'order.items_sent refuses a ticket line with %j',
    (item) => {
      expect(itemsSent(item)).toBe(false);
    },
  );

  it('a print job can carry the names of the modifiers', () => {
    expect(itemAt(hardware, 'PrintTicket.items').required).not.toContain('modifiers');
    expect(at(hardware, 'PrintTicket.items.modifiers')).toMatchObject({ type: 'array', items: { type: 'string' } });
  });
});
