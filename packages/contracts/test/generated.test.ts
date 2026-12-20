import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eventDataSchemas, eventSchemas } from '../src/index.js';
import { type EventRef, type RouteRef, contractsDir, loadJson, loadYaml, openapiFiles } from './specs.js';

type JsonSchema = {
  type?: string | string[];
  format?: string;
  const?: string;
  enum?: string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
};

const routes = loadJson<RouteRef[]>('blueprint-routes.json');
const events = loadJson<EventRef[]>('blueprint-events.json');
const asyncapi = loadYaml('asyncapi.yaml') as { components: { messages: Record<string, { payload: JsonSchema }> } };

const sampleOf = (schema: JsonSchema): unknown => {
  if (schema.const !== undefined) return schema.const;
  if (schema.enum) return schema.enum[0];
  if (schema.type === 'object' && !schema.properties) return {};
  if (schema.properties) return Object.fromEntries(Object.entries(schema.properties).map(([k, v]) => [k, sampleOf(v)]));
  const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
  if (type === 'integer') return 1;
  if (type === 'boolean') return true;
  if (type === 'array') return schema.items ? [sampleOf(schema.items)] : [];
  if (schema.format === 'date-time') return '2026-01-01T00:00:00.000Z';
  if (schema.format === 'uuid') return '0b8f9d4e-5a52-4f0e-9c52-0f4f5f0a1b2c';
  return 'x';
};

describe('generated openapi types', () => {
  it.each(openapiFiles().map((f) => f.replace('.yaml', '')))('has src/generated/%s.ts with every route of the service', (service) => {
    const file = join(contractsDir, 'src/generated', `${service}.ts`);
    expect(existsSync(file)).toBe(true);
    const text = readFileSync(file, 'utf8');
    expect(text).toMatch(/export (interface|type) paths/);
    for (const route of routes.filter((r) => r.service === service)) {
      expect(text).toContain(`"${route.path}":`);
    }
  });
});

describe('event zod schemas', () => {
  it.each(events.map((e) => [e.name, e] as const))('%s: data schema has exactly the payload keys', (_name, event) => {
    const schema = eventDataSchemas[event.name as keyof typeof eventDataSchemas];
    expect(Object.keys(schema.shape).sort()).toEqual([...event.payloadKeys].sort());
  });

  it.each(events.map((e) => [e.name, e] as const))('%s: accepts a valid envelope and rejects a broken one', (_name, event) => {
    const schema = eventSchemas[event.name as keyof typeof eventSchemas];
    const valid = sampleOf(asyncapi.components.messages[event.name]?.payload ?? {}) as { data: Record<string, unknown>; type: string };
    expect(schema.safeParse(valid).success).toBe(true);
    expect(schema.safeParse({ ...valid, type: 'other.event' }).success).toBe(false);
    const missingKey = event.payloadKeys[0] ?? '';
    const { [missingKey]: _removed, ...rest } = valid.data;
    expect(schema.safeParse({ ...valid, data: rest }).success).toBe(false);
    expect(schema.safeParse({ ...valid, data: { ...valid.data, extra: 1 } }).success).toBe(false);
  });
});
