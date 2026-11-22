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
 * Validates the variables every service shares plus the service's own `extra` zod shape.
 * The error lists only variable names and failure kinds, never received values.
 */
export function loadConfig<Extra extends z.ZodRawShape = Record<never, never>>(
  extra?: Extra,
  source: EnvSource = process.env,
): z.infer<z.ZodObject<typeof commonShape & Extra>> {
  const schema = z.object({ ...commonShape, ...extra } as typeof commonShape & Extra);
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const summary = parsed.error.issues
      .map((issue) => `${issue.path.join('.')} (${issue.code})`)
      .join(', ');
    throw new Error(`Invalid environment configuration: ${summary}`);
  }
  return parsed.data;
}
