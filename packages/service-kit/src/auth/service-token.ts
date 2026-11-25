import { z } from 'zod';

export interface ServiceTokenOptions {
  identityUrl: string;
  clientId: string;
  clientSecret: string;
  /** Clock in milliseconds. Tests replace it. */
  now?: () => number;
}

const responseSchema = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() });
const REFRESH_BEFORE_MS = 30_000;

/**
 * Gets service tokens from identity (OAuth client credentials) and keeps each one, per scope,
 * until 30 seconds before it expires. Calls made at the same time share one request.
 */
export function createServiceTokenClient(options: ServiceTokenOptions) {
  const now = options.now ?? Date.now;
  const tokens = new Map<string, { token: string; expiresAt: number }>();
  const pending = new Map<string, Promise<string>>();

  async function request(scope: string): Promise<string> {
    const response = await fetch(`${options.identityUrl}/internal/oauth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: options.clientId,
        client_secret: options.clientSecret,
        scope,
      }),
    });
    if (!response.ok) throw new Error(`identity token request failed: ${response.status}`);
    const parsed = responseSchema.safeParse(await response.json());
    if (!parsed.success) throw new Error('identity token response is invalid');
    tokens.set(scope, { token: parsed.data.access_token, expiresAt: now() + parsed.data.expires_in * 1000 });
    return parsed.data.access_token;
  }

  return {
    async getServiceToken(scope: string): Promise<string> {
      const cached = tokens.get(scope);
      if (cached && cached.expiresAt - REFRESH_BEFORE_MS > now()) return cached.token;
      const inFlight = pending.get(scope) ?? request(scope).finally(() => pending.delete(scope));
      pending.set(scope, inFlight);
      return inFlight;
    },
  };
}
