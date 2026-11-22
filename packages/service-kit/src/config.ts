import { readFileSync } from 'node:fs';
import { z } from 'zod';

const commonShape = {
  SERVICE_NAME: z.string().min(1),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(100).default(10),
  RABBITMQ_URL: z.url(),
};

export type EnvSource = Record<string, string | undefined>;

/**
 * For each variable in `keys`, reads the value from the file named by `<VAR>_FILE` (Docker secrets).
 * Returns the problems found, as variable names only, so no value or path reaches an error.
 */
function readFileVariables(keys: string[], source: EnvSource): { values: EnvSource; problems: string[] } {
  const values = { ...source };
  const problems: string[] = [];
  for (const key of keys) {
    const path = source[`${key}_FILE`];
    if (!path) continue;
    if (source[key] !== undefined) {
      problems.push(`${key} (set twice)`);
      continue;
    }
    try {
      values[key] = readFileSync(path, 'utf8').replace(/\r?\n$/, '');
    } catch {
      problems.push(`${key}_FILE (unreadable)`);
    }
  }
  return { values, problems };
}

/**
 * Validates the variables every service shares plus the service's own `extra` zod shape.
 * The error lists only variable names and failure kinds, never received values.
 */
export function loadConfig<Extra extends z.ZodRawShape = Record<never, never>>(
  extra?: Extra,
  source: EnvSource = process.env,
): z.infer<z.ZodObject<typeof commonShape & Extra>> {
  const schema = z.object({ ...commonShape, ...extra } as typeof commonShape & Extra);
  const { values, problems } = readFileVariables(Object.keys(schema.shape), source);
  if (problems.length > 0) throw new Error(`Invalid environment configuration: ${problems.join(', ')}`);
  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    const summary = parsed.error.issues
      .map((issue) => `${issue.path.join('.')} (${issue.code})`)
      .join(', ');
    throw new Error(`Invalid environment configuration: ${summary}`);
  }
  return parsed.data;
}
