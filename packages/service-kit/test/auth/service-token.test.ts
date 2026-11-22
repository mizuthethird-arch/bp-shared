import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createServiceTokenClient } from '../../src/auth/service-token.js';
import { makeKey, startFakeIdentity, type FakeIdentity } from './helpers/identity-fake.js';

let identity: FakeIdentity;
let now = 1_000_000;

beforeAll(async () => {
  identity = await startFakeIdentity([await makeKey('k')]);
});
afterAll(() => identity.close());
beforeEach(() => {
  identity.tokenRequests.length = 0;
  identity.tokenResponse = { status: 200, body: { access_token: 'service-token-1', expires_in: 300, token_type: 'Bearer' } };
  now = 1_000_000;
});

function client() {
  return createServiceTokenClient({ identityUrl: identity.url, clientId: 'ordering', clientSecret: 'secret', now: () => now });
}

describe('T015.05 getServiceToken', () => {
  it('asks identity for a client-credentials token with the scope', async () => {
    await expect(client().getServiceToken('inventory.reserve')).resolves.toBe('service-token-1');
    const [request] = identity.tokenRequests;
    expect(request?.contentType).toBe('application/x-www-form-urlencoded');
    const form = new URLSearchParams(request?.body);
    expect(Object.fromEntries(form)).toEqual({
      grant_type: 'client_credentials',
      client_id: 'ordering',
      client_secret: 'secret',
      scope: 'inventory.reserve',
    });
  });

  it('reuses the token until 30 s before it expires', async () => {
    const c = client();
    await c.getServiceToken('inventory.reserve');
    now += 269_000;
    await c.getServiceToken('inventory.reserve');
    expect(identity.tokenRequests).toHaveLength(1);
  });

  it('asks again once the token is within 30 s of expiry', async () => {
    const c = client();
    await c.getServiceToken('inventory.reserve');
    now += 271_000;
    identity.tokenResponse = { status: 200, body: { access_token: 'service-token-2', expires_in: 300 } };
    await expect(c.getServiceToken('inventory.reserve')).resolves.toBe('service-token-2');
    expect(identity.tokenRequests).toHaveLength(2);
  });

  it('keeps one token per scope', async () => {
    const c = client();
    await c.getServiceToken('inventory.reserve');
    await c.getServiceToken('catalog.read');
    expect(identity.tokenRequests).toHaveLength(2);
  });

  it('shares one request between calls made at the same time', async () => {
    const c = client();
    await Promise.all([c.getServiceToken('inventory.reserve'), c.getServiceToken('inventory.reserve')]);
    expect(identity.tokenRequests).toHaveLength(1);
  });

  it('throws when identity answers an error and does not cache the failure', async () => {
    const c = client();
    identity.tokenResponse = { status: 401, body: { error: 'invalid_client' } };
    await expect(c.getServiceToken('x')).rejects.toThrow('identity token request failed: 401');
    identity.tokenResponse = { status: 200, body: { access_token: 'ok', expires_in: 300 } };
    await expect(c.getServiceToken('x')).resolves.toBe('ok');
  });

  it('throws when identity answers without a usable token', async () => {
    identity.tokenResponse = { status: 200, body: { access_token: 5 } };
    await expect(client().getServiceToken('x')).rejects.toThrow('identity token response is invalid');
  });
});
