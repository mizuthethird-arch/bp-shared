import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eventSchemas } from '../src/index.js';
import { contractsDir, loadYaml } from './specs.js';

type Schema = {
  $ref?: string;
  type?: string | string[];
  required?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
  enum?: string[];
};
type Content = { $ref?: string; headers?: object; content?: Record<string, { schema?: Schema }> };
type Parameter = { $ref?: string; name?: string; in?: string; required?: boolean; schema?: Schema };
type Operation = {
  operationId?: string;
  summary?: string;
  'x-access'?: string;
  'x-skeleton'?: boolean;
  parameters?: Parameter[];
  requestBody?: Content & { required?: boolean };
  responses: Record<string, Content>;
};
type Spec = {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema>; parameters?: Record<string, Parameter> };
};
type AsyncApi = {
  channels: Record<string, object>;
  operations: Record<string, { action: string; channel: { $ref: string } }>;
};
type Parser = { safeParse: (event: unknown) => { success: boolean } };

const catalog = loadYaml('openapi/catalog.yaml') as unknown as Spec;
const content = loadYaml('openapi/content.yaml') as unknown as Spec;
const ordering = loadYaml('openapi/ordering.yaml') as unknown as Spec;
const asyncapi = loadYaml('asyncapi.yaml') as unknown as AsyncApi;

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const sorted = (names: string[] = []) => [...names].sort();
const jsonOf = (body?: Content) => body?.content?.['application/json']?.schema;

const resolve = (spec: Spec, schema: Schema | undefined): Schema => {
  if (schema === undefined) throw new Error('the schema is missing');
  if (schema.$ref === undefined) return schema;
  return resolve(spec, spec.components.schemas[schema.$ref.split('/').at(-1) ?? '']);
};

const itemOf = (spec: Spec, schema: Schema): Schema => (schema.items ? resolve(spec, schema.items) : schema);

const at = (spec: Spec, path: string): Schema => {
  const [name = '', ...fields] = path.split('.');
  return fields.reduce(
    (parent, field) => resolve(spec, itemOf(spec, parent).properties?.[field]),
    resolve(spec, ref(name)),
  );
};

const itemAt = (spec: Spec, path: string) => itemOf(spec, at(spec, path));
const fieldsOf = (schema: Schema) => sorted(Object.keys(schema.properties ?? {}));

const parameterOf = (spec: Spec, operation: Operation | undefined, name: string) =>
  operation?.parameters
    ?.map((item) => (item.$ref ? spec.components.parameters?.[item.$ref.split('/').at(-1) ?? ''] : item))
    .find((item) => item?.name === name);

describe('versions', () => {
  it('releases contracts 0.84.0', () => {
    const pkg = JSON.parse(readFileSync(join(contractsDir, 'package.json'), 'utf8')) as { version: string };
    expect(pkg.version).toBe('0.84.0');
  });

  it.each([
    ['catalog', catalog, '1.6.0'],
    ['content', content, '0.8.0'],
    ['ordering', ordering, '0.17.0'],
  ])('moves %s one minor version up', (_name, spec, version) => {
    expect(spec.info.version).toBe(version);
  });
});

describe('allergens of the options of a dish', () => {
  it.each([
    ['ModifierAllergen', ['code', 'may_contain']],
    ['MenuModifier', ['allergens', 'allergens_confirmed', 'id', 'name', 'price_delta_cents']],
    ['MenuModifierGroup', ['id', 'max_choices', 'min_choices', 'modifiers', 'name']],
  ])('%s has %j, all required', (name, fields) => {
    expect(fieldsOf(at(catalog, name))).toEqual(fields);
    expect(sorted(at(catalog, name).required)).toEqual(fields);
  });

  it.each(['ModifierAllergen', 'MenuModifier', 'MenuModifierGroup', 'ModifierGroupsWrite.groups.modifiers.allergens'])(
    '%s refuses fields it does not know',
    (path) => {
      expect(itemAt(catalog, path)).toMatchObject({ additionalProperties: false });
    },
  );

  it('Modifier can say its allergens, or null when nobody has said yet', () => {
    expect(fieldsOf(at(catalog, 'Modifier'))).toEqual(['allergens', 'id', 'name', 'price_delta_cents']);
    expect(at(catalog, 'Modifier').required).not.toContain('allergens');
    expect(at(catalog, 'Modifier.allergens')).toMatchObject({
      type: ['array', 'null'],
      items: ref('ModifierAllergen'),
    });
  });

  it('the write takes up to 14 allergens, null or nothing', () => {
    const path = 'ModifierGroupsWrite.groups.modifiers';
    expect(fieldsOf(itemAt(catalog, path))).toEqual(['allergens', 'name', 'price_delta_cents']);
    expect(itemAt(catalog, path).required).not.toContain('allergens');
    expect(at(catalog, `${path}.allergens`)).toMatchObject({ type: ['array', 'null'], maxItems: 14 });
    expect(itemAt(catalog, `${path}.allergens`).required).toEqual(['code']);
    expect(at(catalog, `${path}.allergens.may_contain`)).toMatchObject({ type: 'boolean', default: false });
  });

  it.each(['ModifierAllergen.code', 'ModifierGroupsWrite.groups.modifiers.allergens.code'])(
    '%s is one of the 14 codes of the dishes',
    (path) => {
      expect(at(catalog, path).enum).toHaveLength(14);
      expect(at(catalog, path).enum).toEqual(at(catalog, 'AllergenCode').enum);
    },
  );

  it('the menu shows the allergens of every option', () => {
    expect(at(catalog, 'MenuItem.modifier_groups').items).toEqual(ref('MenuModifierGroup'));
    expect(at(catalog, 'MenuModifierGroup.modifiers').items).toEqual(ref('MenuModifier'));
    expect(at(catalog, 'MenuModifier.allergens')).toMatchObject({ type: 'array', items: ref('MenuAllergen') });
    expect(at(catalog, 'MenuModifier.allergens_confirmed').type).toBe('boolean');
  });

  it.each([
    ['name', { type: 'string', maxLength: 40 }],
    ['price_delta_cents', { type: 'integer', minimum: 0, maximum: 100000 }],
  ])('MenuModifier.%s keeps the limits of Modifier', (field, limits) => {
    expect(at(catalog, `MenuModifier.${field}`)).toMatchObject(limits);
  });

  it.each([
    ['name', { type: 'string', maxLength: 40 }],
    ['min_choices', { type: 'integer', minimum: 0, maximum: 10 }],
    ['max_choices', { type: 'integer', minimum: 1, maximum: 10 }],
  ])('MenuModifierGroup.%s keeps the limits of ModifierGroup', (field, limits) => {
    expect(at(catalog, `MenuModifierGroup.${field}`)).toMatchObject(limits);
  });

  it('the filter of the menu explains what happens to the options', () => {
    const filter = parameterOf(catalog, catalog.paths['/menu']?.['get'], 'exclude_allergens');
    expect(JSON.stringify(filter)).toMatch(/option/);
    expect(JSON.stringify(filter)).toContain('min_choices');
  });
});

describe('dates and translations of a combo', () => {
  it.each(['BundleWrite', 'Bundle', 'MenuBundle'])('%s can have a first and a last day', (name) => {
    for (const field of ['starts_on', 'ends_on']) {
      expect(at(catalog, name).required).not.toContain(field);
      expect(at(catalog, `${name}.${field}`)).toMatchObject({ type: ['string', 'null'], format: 'date' });
    }
  });

  it.each(['starts_on', 'ends_on'])('BundleWrite.%s is null by default', (field) => {
    expect(at(catalog, `BundleWrite.${field}`)).toMatchObject({ default: null });
  });

  it.each([
    ['BundleWrite', 'BundleTranslationsWrite'],
    ['Bundle', 'BundleTranslations'],
  ])('%s can have %s', (name, translations) => {
    expect(at(catalog, name).required).not.toContain('translations');
    expect(at(catalog, name).properties?.['translations']).toEqual(ref(translations));
  });

  it('the menu gives one language, without the translations', () => {
    expect(at(catalog, 'MenuBundle').properties).not.toHaveProperty('translations');
  });

  it.each(['BundleTranslationsWrite', 'BundleTranslations'])('%s has gl, en and pt and nothing else', (name) => {
    expect(fieldsOf(at(catalog, name))).toEqual(['en', 'gl', 'pt']);
    expect(at(catalog, name)).toMatchObject({ additionalProperties: false });
  });

  it('the write needs no language and the answer always has the three', () => {
    expect(at(catalog, 'BundleTranslationsWrite').required ?? []).toEqual([]);
    expect(sorted(at(catalog, 'BundleTranslations').required)).toEqual(['en', 'gl', 'pt']);
  });

  it.each(['gl', 'en', 'pt'])('the write of %s has optional texts with the limits of the combo', (locale) => {
    const path = `BundleTranslationsWrite.${locale}`;
    expect(fieldsOf(at(catalog, path))).toEqual(['courses', 'description', 'name']);
    expect(at(catalog, path).required ?? []).toEqual([]);
    expect(at(catalog, path)).toMatchObject({ additionalProperties: false });
    expect(at(catalog, `${path}.name`)).toMatchObject({ type: ['string', 'null'], maxLength: 80 });
    expect(at(catalog, `${path}.description`)).toMatchObject({ type: ['string', 'null'], maxLength: 500 });
    expect(at(catalog, `${path}.courses`)).toMatchObject({ type: 'array', maxItems: 8 });
    expect(itemAt(catalog, `${path}.courses`)).toMatchObject({ type: ['string', 'null'], maxLength: 40 });
  });

  it.each(['gl', 'en', 'pt'])('the answer of %s has every text, null where missing', (locale) => {
    const path = `BundleTranslations.${locale}`;
    expect(fieldsOf(at(catalog, path))).toEqual(['courses', 'description', 'name']);
    expect(sorted(at(catalog, path).required)).toEqual(['courses', 'description', 'name']);
    expect(at(catalog, `${path}.name`).type).toEqual(['string', 'null']);
    expect(at(catalog, `${path}.description`).type).toEqual(['string', 'null']);
    expect(at(catalog, `${path}.courses`).type).toBe('array');
    expect(itemAt(catalog, `${path}.courses`).type).toEqual(['string', 'null']);
  });
});

describe('the table asks for the bill or the waiter', () => {
  const bill = ordering.paths['/qr/{token}/bill']?.['get'];
  const call = ordering.paths['/qr/{token}/calls']?.['post'];

  it.each([
    ['bill', bill, 'getQrByTokenBill', ['200', '404', '410', '429', '503']],
    ['call', call, 'postQrByTokenCalls', ['204', '400', '404', '410', '429', '503']],
  ])('%s is public, with its answers', (_name, operation, operationId, codes) => {
    expect(operation?.operationId).toBe(operationId);
    expect(operation?.['x-access']).toBe('pub');
    expect(operation?.['x-skeleton']).toBeUndefined();
    expect(sorted(Object.keys(operation?.responses ?? {}))).toEqual(codes);
    expect(parameterOf(ordering, operation, 'token')).toMatchObject({ in: 'path', required: true });
  });

  it.each([
    ['bill', bill, ['404', '410', '429', '503']],
    ['call', call, ['400', '404', '410', '429', '503']],
  ])('%s answers its refusals with an Error', (_name, operation, codes) => {
    for (const code of codes) expect(jsonOf(operation?.responses[code])).toEqual(ref('Error'));
  });

  it.each([
    ['bill', bill],
    ['call', call],
  ])('%s says when to try again', (_name, operation) => {
    expect(operation?.responses['429']?.headers).toHaveProperty('Retry-After');
    expect(operation?.responses['503']?.headers).toHaveProperty('Retry-After');
  });

  it('the bill has its lines and totals and no other data', () => {
    expect(jsonOf(bill?.responses['200'])).toEqual(ref('TableBill'));
    const fields = ['lines', 'paid_cents', 'table_label', 'total_cents'];
    expect(fieldsOf(at(ordering, 'TableBill'))).toEqual(fields);
    expect(sorted(at(ordering, 'TableBill').required)).toEqual(fields);
    expect(at(ordering, 'TableBill.lines').type).toBe('array');
    expect(fieldsOf(itemAt(ordering, 'TableBill.lines'))).toEqual(['name', 'qty', 'total_cents']);
    expect(sorted(itemAt(ordering, 'TableBill.lines').required)).toEqual(['name', 'qty', 'total_cents']);
  });

  it.each(['total_cents', 'paid_cents', 'lines.qty', 'lines.total_cents'])('TableBill.%s is an integer', (field) => {
    expect(at(ordering, `TableBill.${field}`).type).toBe('integer');
  });

  it('the call takes only its kind', () => {
    expect(call?.requestBody?.required).toBe(true);
    expect(jsonOf(call?.requestBody)).toEqual(ref('TableCall'));
    expect(fieldsOf(at(ordering, 'TableCall'))).toEqual(['kind']);
    expect(at(ordering, 'TableCall')).toMatchObject({ required: ['kind'], additionalProperties: false });
    expect(at(ordering, 'TableCall.kind').enum).toEqual(['waiter', 'bill']);
  });
});

describe('table.called', () => {
  const data = { table_id: 't-4', table_label: 'Mesa 4', kind: 'waiter' };
  const accepts = (change: object) => {
    const parser = (eventSchemas as unknown as Record<string, Parser | undefined>)['table.called'];
    if (parser === undefined) throw new Error('table.called is missing');
    return parser.safeParse({
      id: randomUUID(),
      type: 'table.called',
      occurred_at: '2026-12-25T12:00:00.000Z',
      producer: 'ordering',
      venue_id: 'bar-praza',
      data,
      ...change,
    }).success;
  };

  it('has its channel on the events exchange', () => {
    expect(asyncapi.channels['table.called']).toMatchObject({
      address: 'table.called',
      messages: { 'table.called': { $ref: '#/components/messages/table.called' } },
      bindings: { amqp: { is: 'routingKey', exchange: { name: 'bp.events', type: 'topic', durable: true } } },
    });
  });

  it('is published by ordering and consumed by realtime only', () => {
    const operations = Object.entries(asyncapi.operations)
      .filter(([, operation]) => operation.channel.$ref === '#/channels/table.called')
      .map(([name, operation]) => [name, operation.action]);
    expect(operations).toEqual([
      ['orderingPublishTableCalled', 'send'],
      ['realtimeConsumeTableCalled', 'receive'],
    ]);
  });

  it.each(['waiter', 'bill'])('accepts a call for the %s', (kind) => {
    expect(accepts({ data: { ...data, kind } })).toBe(true);
  });

  it.each([
    ['another kind', { data: { ...data, kind: 'help' } }],
    ['no table_id', { data: { table_label: 'Mesa 4', kind: 'waiter' } }],
    ['no table_label', { data: { table_id: 't-4', kind: 'waiter' } }],
    ['no kind', { data: { table_id: 't-4', table_label: 'Mesa 4' } }],
    ['a table_id that is not text', { data: { ...data, table_id: 4 } }],
    ['the token of the QR', { data: { ...data, token: 'secret' } }],
    ['another producer', { producer: 'booking' }],
  ])('refuses %s', (_name, change) => {
    expect(accepts(change)).toBe(false);
  });
});

describe('archived announcements and posts', () => {
  const contentManage = 'admin:content.manage';

  it.each([
    ['/announcements/{id}', 'delete', 'deleteAnnouncementsById', ['204', '401', '403', '404']],
    ['/social/posts/{id}', 'delete', 'deleteSocialPostsById', ['204', '401', '403', '404']],
    ['/content/announcements', 'get', 'getContentAnnouncements', ['200', '401', '403', '422']],
    ['/social/posts', 'get', 'getSocialPosts', ['200', '401', '403', '422']],
  ])('%s %s is %s, for content.manage', (path, method, operationId, codes) => {
    const operation = content.paths[path]?.[method];
    expect(operation?.operationId).toBe(operationId);
    expect(operation?.['x-access']).toBe(contentManage);
    expect(sorted(Object.keys(operation?.responses ?? {}))).toEqual(codes);
  });

  it('says that an announcement is archived and its record stays', () => {
    expect(content.paths['/announcements/{id}']?.['delete']?.summary).toBe(
      'Archive an announcement: it leaves the public site and the list, and its record stays',
    );
  });

  it('says that a published post is archived', () => {
    expect(JSON.stringify(content.paths['/social/posts/{id}']?.['delete'])).toMatch(/archive/i);
  });

  it.each(['/content/announcements', '/social/posts'])('%s lists the archived ones only when asked', (path) => {
    const archived = parameterOf(content, content.paths[path]?.['get'], 'archived');
    expect(archived).toMatchObject({ in: 'query', schema: { type: 'boolean', default: false } });
    expect(archived?.required ?? false).toBe(false);
  });

  it('the public list has no archived filter', () => {
    expect(parameterOf(content, content.paths['/announcements']?.['get'], 'archived')).toBeUndefined();
  });

  it.each([
    ['Announcement', ['active', 'archived_at', 'ends_at', 'id', 'text_es', 'text_gl', 'updated_at', 'updated_by']],
    [
      'SocialPost',
      [
        'archived_at',
        'caption',
        'id',
        'image_id',
        'kind',
        'last_error',
        'provider',
        'published_at',
        'scheduled_at',
        'status',
      ],
    ],
  ])('%s can say when it was archived', (name, fields) => {
    expect(fieldsOf(at(content, name))).toEqual(fields);
    expect(sorted(at(content, name).required)).toEqual(fields.filter((field) => field !== 'archived_at'));
    expect(at(content, `${name}.archived_at`)).toMatchObject({ type: ['string', 'null'], format: 'date-time' });
  });
});
