import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTokenVerifier } from '../../src/auth/jwks.js';
import { AppError } from '../../src/errors.js';
import { ISSUER, makeKey, signToken, startFakeIdentity, type FakeIdentity, type TestKey } from './helpers/identity-fake.js';

let key: TestKey;
let identity: FakeIdentity;

beforeAll(async () => {
  key = await makeKey('key-1');
  identity = await startFakeIdentity([key]);
});
afterAll(() => identity.close());

function verifier(overrides = {}) {
  return createTokenVerifier({ jwksUrl: `${identity.url}/jwks`, issuer: ISSUER, ...overrides });
}

describe('T015.02 JWKS token verifier', () => {
  it('accepts a valid ES256 token and returns its claims', async () => {
    const claims = await verifier().verify(await signToken({ key }), 'staff');
    expect(claims.sub).toBe('user-1');
    expect(claims.venue_id).toBe('venue-1');
  });

  it('caches the key set between verifications', async () => {
    const before = identity.jwksRequests();
    const v = verifier();
    await v.verify(await signToken({ key }), 'staff');
    await v.verify(await signToken({ key }), 'staff');
    expect(identity.jwksRequests() - before).toBe(1);
  });

  it('refetches the key set when the token has an unknown kid', async () => {
    const v = verifier({ cooldownMs: 0 });
    await v.verify(await signToken({ key }), 'staff');
    const rotated = await makeKey('key-2');
    identity.setKeys([key, rotated]);
    await expect(v.verify(await signToken({ key: rotated }), 'staff')).resolves.toMatchObject({ sub: 'user-1' });
    identity.setKeys([key]);
  });

  it.each([
    ['an unknown kid', async () => signToken({ key: await makeKey('other') })],
    ['a wrong audience', async () => signToken({ key, aud: 'customer' })],
    ['a wrong issuer', async () => signToken({ key, iss: 'https://evil.test' })],
    ['an expired token', async () => signToken({ key, expiresInSeconds: -120 })],
    ['a token signed by another key with the same kid', async () => signToken({ key: { ...(await makeKey('key-1')) } })],
    ['garbage', async () => 'not-a-jwt'],
  ])('rejects %s with 401 session_expired', async (_name, makeToken) => {
    const error = await verifier({ cooldownMs: 0 }).verify(await makeToken(), 'staff').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: 'session_expired' });
  });

  it('rejects a token signed with HS256', async () => {
    const { SignJWT } = await import('jose');
    const token = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setIssuer(ISSUER).setAudience('staff').setExpirationTime('5m').sign(new TextEncoder().encode('s'.repeat(32)));
    await expect(verifier().verify(token, 'staff')).rejects.toMatchObject({ code: 'session_expired' });
  });

  it('answers session_expired when identity is down', async () => {
    const down = createTokenVerifier({ jwksUrl: 'http://127.0.0.1:1/jwks', issuer: ISSUER });
    await expect(down.verify(await signToken({ key }), 'staff')).rejects.toMatchObject({ code: 'session_expired' });
  });
});

describe('T015.06 clock skew', () => {
  it('accepts a token expired 20 s ago with the default 30 s skew', async () => {
    await expect(verifier().verify(await signToken({ key, expiresInSeconds: -20 }), 'staff')).resolves.toBeDefined();
  });

  it('rejects a token expired 20 s ago when skew is 5 s', async () => {
    await expect(verifier({ clockSkewSeconds: 5 }).verify(await signToken({ key, expiresInSeconds: -20 }), 'staff')).rejects.toMatchObject({ code: 'session_expired' });
  });
});
