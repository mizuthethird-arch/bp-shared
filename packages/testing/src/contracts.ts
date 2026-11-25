import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { eventSchemas, type EventName } from '@barpraza/contracts';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

interface Operation {
  operationId?: string;
  'x-access': string;
  'x-skeleton'?: boolean;
  responses: Record<string, { content?: { 'application/json'?: { schema?: unknown } } }>;
}

interface Spec {
  paths: Record<string, Record<string, Operation>>;
  components: unknown;
}

const root = dirname(createRequire(import.meta.url).resolve('@barpraza/contracts/asyncapi.yaml'));
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats.default(ajv);

/** Reads the OpenAPI contract of a service from @barpraza/contracts. */
export function loadSpec(service: string): Spec {
  try {
    return parse(readFileSync(join(root, 'openapi', `${service}.yaml`), 'utf8')) as Spec;
  } catch {
    throw new Error(`no OpenAPI contract for service ${service}`);
  }
}

function findOperation(spec: Spec, operationId: string): Operation | undefined {
  return Object.values(spec.paths)
    .flatMap((methods) => Object.values(methods))
    .find((operation) => operation.operationId === operationId);
}

/** The part of a supertest response that the contract check reads. */
export interface HttpResult {
  status: number;
  body: unknown;
}

/** Fails unless the response status is declared for the operation and the body fits its JSON schema. */
export function expectMatchesOpenApi(res: HttpResult, service: string, operationId: string): void {
  const spec = loadSpec(service);
  const operation = findOperation(spec, operationId);
  if (operation === undefined) throw new Error(`operation ${operationId} is not in the ${service} contract`);
  const response = operation.responses[String(res.status)];
  if (response === undefined) {
    throw new Error(`${service}.${operationId} does not declare status ${String(res.status)}`);
  }
  const schema = response.content?.['application/json']?.schema;
  if (schema === undefined) return;
  const validate = ajv.compile({ ...(schema as object), components: spec.components });
  if (!validate(res.body)) {
    throw new Error(`${service}.${operationId} body does not match: ${ajv.errorsText(validate.errors)}`);
  }
}

/** Fails unless the message fits the zod schema of the named event in @barpraza/contracts. */
export function expectEventMatches(message: unknown, name: string): void {
  const schema = (eventSchemas as Record<string, (typeof eventSchemas)[EventName] | undefined>)[name];
  if (schema === undefined) throw new Error(`unknown event ${name}`);
  const result = schema.safeParse(message);
  if (!result.success) throw new Error(`event ${name} does not match: ${result.error.message}`);
}
