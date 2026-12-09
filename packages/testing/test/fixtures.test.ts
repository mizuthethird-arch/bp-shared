import { createRemoteJWKSet, jwtVerify } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BAR_PRAZA_VENUE_ID, ROLE_IDS, startTestJwks, type TestJwks } from '../src/index.js';

let jwks: TestJwks;
let keys: ReturnType<typeof createRemoteJWKSet>;

beforeAll(async () => {
  jwks = await startTestJwks();
  keys = createRemoteJWKSet(new URL(`${jwks.url}/jwks`));
});
afterAll(() => jwks.close());

describe('token fixtures', () => {
  it('signs a staff token that verifies against the test JWKS', async () => {
    const token = await jwks.signStaffToken({ role: 'owner', perms: ['orders.view'] });
    const { payload } = await jwtVerify(token, keys, { issuer: jwks.issuer, audience: 'staff' });
    expect(payload).toMatchObject({ role: 'owner', permissions: ['orders.view'], venue_id: BAR_PRAZA_VENUE_ID });
  });

  it('adds the staff and device names when asked, as identity does', async () => {
    const token = await jwks.signStaffToken({ role: 'owner', perms: [], name: 'Lucía', deviceName: 'Barra 1' });
    const { payload } = await jwtVerify(token, keys, { issuer: jwks.issuer, audience: 'staff' });
    expect(payload).toMatchObject({ name: 'Lucía', device_name: 'Barra 1' });
  });

  it('signs a customer token with the customer audience', async () => {
    const token = await jwks.signCustomerToken();
    const { payload } = await jwtVerify(token, keys, { issuer: jwks.issuer, audience: 'customer' });
    expect(payload.sub).toBeTruthy();
  });

  it('signs a service token with the service audience and a scope claim', async () => {
    const token = await jwks.signServiceToken({ sub: 'reports', scope: 'exports.write' });
    const { payload } = await jwtVerify(token, keys, { issuer: jwks.issuer, audience: 'service' });
    expect([payload.sub, payload.scope]).toEqual(['reports', 'exports.write']);
  });

  it('signs an expired service token when asked', async () => {
    const token = await jwks.signServiceToken({ sub: 'reports', scope: 'x', expiresInSeconds: -10 });
    await expect(jwtVerify(token, keys, { issuer: jwks.issuer })).rejects.toThrow();
  });

  it('signs an expired token when asked', async () => {
    const token = await jwks.signStaffToken({ role: 'floor', perms: [], expiresInSeconds: -10 });
    await expect(jwtVerify(token, keys, { issuer: jwks.issuer })).rejects.toThrow();
  });

  it('answers 404 for other paths', async () => {
    expect((await fetch(`${jwks.url}/other`)).status).toBe(404);
  });

  it('has fixed ids for the venue and the three roles', () => {
    expect(BAR_PRAZA_VENUE_ID).toBe('11111111-1111-1111-1111-111111111111');
    expect(ROLE_IDS).toEqual({
      owner: '22222222-2222-2222-2222-222222222222',
      floor: '33333333-3333-3333-3333-333333333333',
      kitchen: '44444444-4444-4444-4444-444444444444',
    });
  });
});
