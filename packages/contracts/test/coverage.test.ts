import { describe, expect, it } from 'vitest';
import { type EventRef, type RouteRef, loadJson, loadYaml, openapiFiles } from './specs.js';

const routes = loadJson<RouteRef[]>('blueprint-routes.json');
const events = loadJson<EventRef[]>('blueprint-events.json');

const services = [
  'gateway', 'identity', 'venue', 'realtime', 'catalog', 'ordering', 'reports',
  'payments', 'inventory', 'customers', 'content', 'notify', 'ops', 'fiscal',
  'growth', 'booking', 'staffing', 'hardware', 'channels', 'intel', 'procurement',
];

const filesWithRoute = (route: RouteRef): string[] =>
  openapiFiles().filter((file) => {
    const paths = (loadYaml(`openapi/${file}`).paths ?? {}) as Record<string, Record<string, unknown>>;
    return paths[route.path]?.[route.method.toLowerCase()] !== undefined;
  });

describe('openapi files', () => {
  it('has one file for each of the 21 services', () => {
    expect(openapiFiles().sort()).toEqual(services.map((s) => `${s}.yaml`).sort());
  });

  it.each(routes.map((r) => [`${r.method} ${r.path}`, r] as const))(
    'has %s in exactly one file, the file of its service',
    (_name, route) => {
      expect(filesWithRoute(route)).toEqual([`${route.service}.yaml`]);
    },
  );
});

describe('asyncapi.yaml', () => {
  const asyncapi = loadYaml('asyncapi.yaml') as {
    components: {
      messages: Record<string, { payload: { required: string[]; properties: { data: { properties: Record<string, unknown> } } } }>;
    };
  };

  it.each(events.map((e) => [e.name, e] as const))('has a message for %s with the envelope and its payload keys', (_name, event) => {
    const message = asyncapi.components.messages[event.name];
    expect(message).toBeDefined();
    expect(message?.payload.required).toEqual(['id', 'type', 'occurred_at', 'producer', 'venue_id', 'data']);
    expect(Object.keys(message?.payload.properties.data.properties ?? {})).toEqual(expect.arrayContaining(event.payloadKeys));
  });
});
