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

export const loadYaml = (relativePath: string): Record<string, unknown> =>
  parse(readFileSync(join(contractsDir, relativePath), 'utf8')) as Record<string, unknown>;

export const openapiFiles = (): string[] =>
  readdirSync(join(contractsDir, 'openapi')).filter((file) => file.endsWith('.yaml'));
