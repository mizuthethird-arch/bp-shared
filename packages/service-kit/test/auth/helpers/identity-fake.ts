import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT, type JWK, type KeyLike } from 'jose';

export const ISSUER = 'https://identity.test';

export interface TestKey {
  kid: string;
  privateKey: KeyLike;
  publicJwk: JWK;
}

/** Generates an EC P-256 key pair with its public JWK, like identity's ES256 signing keys. */
export async function makeKey(kid: string): Promise<TestKey> {
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  return { kid, privateKey, publicJwk: { ...(await exportJWK(publicKey)), kid, alg: 'ES256', use: 'sig' } };
}

export interface TokenOptions {
  key: TestKey;
  aud?: string;
  iss?: string;
  sub?: string;
  expiresInSeconds?: number;
  claims?: Record<string, unknown>;
}

export function signToken(options: TokenOptions): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ venue_id: 'venue-1', role: 'waiter', permissions: ['orders.view'], ...options.claims })
    .setProtectedHeader({ alg: 'ES256', kid: options.key.kid })
    .setIssuer(options.iss ?? ISSUER)
    .setAudience(options.aud ?? 'staff')
    .setSubject(options.sub ?? 'user-1')
    .setIssuedAt(now - 3600)
    .setExpirationTime(now + (options.expiresInSeconds ?? 600))
    .sign(options.key.privateKey);
}

export interface FakeIdentity {
  url: string;
  setKeys(keys: TestKey[]): void;
  jwksRequests(): number;
  tokenRequests: Array<{ body: string; contentType: string | undefined }>;
  tokenResponse: { status: number; body: unknown };
  close(): Promise<void>;
}

/** A local HTTP server that plays identity: GET /jwks and POST /internal/oauth/token. */
export async function startFakeIdentity(keys: TestKey[]): Promise<FakeIdentity> {
  let current = keys;
  let jwksCount = 0;
  const fake = {
    tokenRequests: [] as FakeIdentity['tokenRequests'],
    tokenResponse: { status: 200, body: { access_token: 'service-token-1', expires_in: 300, token_type: 'Bearer' } } as FakeIdentity['tokenResponse'],
  };
  const server: Server = createServer((req, res) => {
    if (req.url === '/jwks') {
      jwksCount += 1;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ keys: current.map((key) => key.publicJwk) }));
      return;
    }
    if (req.url === '/internal/oauth/token' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        fake.tokenRequests.push({ body, contentType: req.headers['content-type'] });
        res.statusCode = fake.tokenResponse.status;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(fake.tokenResponse.body));
      });
      return;
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return Object.assign(fake, {
    url,
    setKeys: (next: TestKey[]) => {
      current = next;
    },
    jwksRequests: () => jwksCount,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  });
}
