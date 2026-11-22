import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

export const contractsDir = join(import.meta.dirname, '..');

export interface RouteRef {
  service: string;
  method: string;
  path: string;
  access: string;
}

export interface EventRef {
  name: string;
  producer: string;
  consumers: string[];
  payloadKeys: string[];
}

export const loadJson = <T>(file: string): T =>
  JSON.parse(readFileSync(join(contractsDir, 'test/fixtures', file), 'utf8')) as T;

const cache = new Map<string, Record<string, unknown>>();

export const loadYaml = (relativePath: string): Record<string, unknown> => {
  const cached = cache.get(relativePath);
  if (cached) return cached;
  const parsed = parse(readFileSync(join(contractsDir, relativePath), 'utf8')) as Record<string, unknown>;
  cache.set(relativePath, parsed);
  return parsed;
};

export const openapiFiles = (): string[] =>
  readdirSync(join(contractsDir, 'openapi')).filter((file) => file.endsWith('.yaml'));
