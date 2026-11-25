import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { StaffIdentity } from './identity.js';

const identitySchema = z.object({
  userId: z.string(),
  venueId: z.string(),
  role: z.string(),
  permissions: z.array(z.string()),
});

function sign(payload: string, requestId: string, key: string): Buffer {
  return createHmac('sha256', key).update(`${payload}\n${requestId}`).digest();
}

/**
 * Builds the X-BP-Identity value: base64url(identity JSON) + "." + base64url(HMAC-SHA-256 of the
 * payload and the request id). The gateway uses it; services only use it in tests.
 */
export function signInternalHeader(identity: StaffIdentity, requestId: string, key: string): string {
  const payload = Buffer.from(JSON.stringify(identity)).toString('base64url');
  return `${payload}.${sign(payload, requestId, key).toString('base64url')}`;
}

/** Returns the identity signed by the gateway when the signature matches the request id, otherwise null. */
export function verifyInternalHeader(header: string | undefined, requestId: string, key: string): StaffIdentity | null {
  const [payload, signature, ...rest] = (header ?? '').split('.');
  if (!payload || !signature || rest.length > 0) return null;
  const given = Buffer.from(signature, 'base64url');
  const expected = sign(payload, requestId, key);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const parsed = identitySchema.safeParse(JSON.parse(Buffer.from(payload, 'base64url').toString()));
  return parsed.success ? parsed.data : null;
}
