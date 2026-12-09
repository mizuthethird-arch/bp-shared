import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { BAR_PRAZA_VENUE_ID, type RoleKey } from './ids.js';

export const TEST_ISSUER = 'https://identity.test';

export interface StaffTokenOptions {
  role: RoleKey;
  perms: string[];
  sub?: string;
  expiresInSeconds?: number;
  name?: string;
  deviceName?: string;
}

export interface TestJwks {
  url: string;
  issuer: string;
  signStaffToken(options: StaffTokenOptions): Promise<string>;
  signCustomerToken(options?: { sub?: string; expiresInSeconds?: number }): Promise<string>;
  signServiceToken(options: { sub: string; scope: string; expiresInSeconds?: number }): Promise<string>;
  close(): Promise<void>;
}

/**
 * A local identity stand-in: serves GET /jwks and signs staff and customer access tokens with the
 * same ES256 key, using the claims identity issues (iss, aud, sub, venue_id, role, permissions).
 */
export async function startTestJwks(): Promise<TestJwks> {
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'ES256', use: 'sig' };

  const sign = (audience: string, sub: string, expiresInSeconds: number, claims: Record<string, unknown>) => {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key' })
      .setIssuer(TEST_ISSUER)
      .setAudience(audience)
      .setSubject(sub)
      .setIssuedAt(now - 3600)
      .setExpirationTime(now + expiresInSeconds)
      .sign(privateKey);
  };

  const server = createServer((req, res) => {
    if (req.url === '/jwks') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;

  return {
    url,
    issuer: TEST_ISSUER,
    signStaffToken: ({ role, perms, sub = 'staff-1', expiresInSeconds = 600, name, deviceName }) =>
      sign('staff', sub, expiresInSeconds, {
        venue_id: BAR_PRAZA_VENUE_ID,
        role,
        permissions: perms,
        ...(name === undefined ? {} : { name }),
        ...(deviceName === undefined ? {} : { device_name: deviceName }),
      }),
    signCustomerToken: ({ sub = 'customer-1', expiresInSeconds = 600 } = {}) =>
      sign('customer', sub, expiresInSeconds, {}),
    signServiceToken: ({ sub, scope, expiresInSeconds = 600 }) => sign('service', sub, expiresInSeconds, { scope }),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
