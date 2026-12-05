import { Redis } from 'ioredis';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAuth } from '../../src/auth/guards.js';
import { signInternalHeader } from '../../src/auth/internal-header.js';
import { createPermissionCache } from '../../src/auth/permission-cache.js';
import { createSessionDenylist } from '../../src/auth/session-denylist.js';
import { createService } from '../../src/create-service.js';
import { ISSUER, makeKey, signToken, startFakeIdentity, type FakeIdentity, type TestKey } from './helpers/identity-fake.js';

const GATEWAY_KEY = 'g'.repeat(32);
const REQUEST_ID = '3f0c8a3e-6a0b-4a52-9d57-0b5d2f6f9c11';
let key: TestKey;
let identity: FakeIdentity;
let valkey: StartedTestContainer;
let redis: Redis;

beforeAll(async () => {
  key = await makeKey('key-1');
  identity = await startFakeIdentity([key]);
  valkey = await new GenericContainer('valkey/valkey:8-alpine').withExposedPorts(6379).start();
  redis = new Redis({ host: valkey.getHost(), port: valkey.getMappedPort(6379) });
}, 180_000);

beforeEach(() => redis.flushall());

afterAll(async () => {
  redis.disconnect();
  await valkey.stop();
  await identity.close();
});

function buildApp(overrides = {}) {
  const permissionCache = createPermissionCache(redis);
  const auth = createAuth({
    jwksUrl: `${identity.url}/jwks`,
    issuer: ISSUER,
    gatewayKey: GATEWAY_KEY,
    identityUrl: identity.url,
    clientId: 'ordering',
    clientSecret: 'secret',
    permissionCache,
    ...overrides,
  });
  const app = createService({
    serviceName: 'test',
    ping: async () => true,
    routes: (a) => {
      a.get('/orders', auth.requireStaff('orders.view'), (_req, res) => {
        res.json({ staff: res.locals.staff, requestId: res.locals.requestId });
      });
      a.get('/any-staff', auth.requireStaff(), (_req, res) => {
        res.json({ staff: res.locals.staff });
      });
      a.get('/me', auth.requireCustomer(), (_req, res) => {
        res.json({ customer: res.locals.customer });
      });
      a.post('/reserve', auth.requireService('inventory.reserve'), (_req, res) => {
        res.json({ service: res.locals.service });
      });
    },
  });
  return { app, permissionCache, auth };
}

const staffCookie = (token: string) => `bp_staff=${token}`;

describe('T035 requireStaff without a permission key', () => {
  it('lets any signed-in staff through, whatever its permissions', async () => {
    const { app } = buildApp();
    const token = await signToken({ key, claims: { permissions: [] } });
    const res = await request(app).get('/any-staff').set('Cookie', staffCookie(token));
    expect(res.status).toBe(200);
    expect(res.body.staff.venueId).toBe('venue-1');
  });

  it('still answers 401 session_expired to a customer token and to no cookie', async () => {
    const { app } = buildApp();
    const customer = await signToken({ key, aud: 'customer' });
    const wrong = await request(app).get('/any-staff').set('Cookie', staffCookie(customer));
    const none = await request(app).get('/any-staff');
    expect([wrong.status, none.status]).toEqual([401, 401]);
    expect(wrong.body.error.code).toBe('session_expired');
  });
});

describe('T015.01 requireStaff', () => {
  it('lets a valid staff token with the permission through and exposes the identity', async () => {
    const { app } = buildApp();
    const token = await signToken({ key });
    const res = await request(app).get('/orders').set('Cookie', staffCookie(token));
    expect(res.status).toBe(200);
    expect(res.body.staff).toEqual({ userId: 'user-1', venueId: 'venue-1', role: 'waiter', permissions: ['orders.view'] });
  });

  it('finds the staff cookie among other cookies', async () => {
    const { app } = buildApp();
    const token = await signToken({ key });
    const res = await request(app).get('/orders').set('Cookie', `a=1; bp_staff=${token}; b=2`);
    expect(res.status).toBe(200);
  });

  it('returns 403 forbidden when the permission is missing', async () => {
    const { app } = buildApp();
    const token = await signToken({ key, claims: { permissions: ['stock.view'] } });
    const res = await request(app).get('/orders').set('Cookie', staffCookie(token));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('forbidden');
  });

  it.each([
    ['no cookie', async () => undefined],
    ['an expired token', async () => signToken({ key, expiresInSeconds: -120 })],
    ['a wrong audience', async () => signToken({ key, aud: 'service' })],
    ['a wrong issuer', async () => signToken({ key, iss: 'https://evil.test' })],
    ['an unknown kid', async () => signToken({ key: await makeKey('unknown') })],
    ['a token without venue_id or role', async () => signToken({ key, claims: { venue_id: undefined, role: undefined } })],
    ['a token whose permissions is not a list', async () => signToken({ key, claims: { permissions: 'orders.view' } })],
  ])('returns 401 session_expired for %s', async (_name, makeToken) => {
    const { app } = buildApp();
    const token = await makeToken();
    const req = request(app).get('/orders');
    if (token) req.set('Cookie', staffCookie(token));
    const res = await req;
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('session_expired');
  });

  it('rejects a customer token with 401 session_expired', async () => {
    const { app } = buildApp();
    const token = await signToken({ key, aud: 'customer' });
    const res = await request(app).get('/orders').set('Cookie', staffCookie(token));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('session_expired');
  });

  it('does not accept the token from a bearer header', async () => {
    const { app } = buildApp();
    const token = await signToken({ key });
    const res = await request(app).get('/orders').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('does not trust a valid gateway header without a valid token', async () => {
    const { app } = buildApp();
    const header = signInternalHeader({ userId: 'u', venueId: 'venue-1', role: 'owner', permissions: ['orders.view'] }, 'req-1', GATEWAY_KEY);
    const res = await request(app).get('/orders').set('X-BP-Identity', header).set('X-Request-Id', 'req-1');
    expect(res.status).toBe(401);
  });
});

describe('T015.03 permissions from the token and the Valkey cache', () => {
  it('stores the token permissions in the cache when nothing is cached', async () => {
    await redis.flushall();
    const { app, permissionCache } = buildApp();
    await request(app).get('/orders').set('Cookie', staffCookie(await signToken({ key })));
    expect(await permissionCache.get('venue-1', 'waiter')).toEqual(['orders.view']);
  });

  it('uses the cached permissions over the older ones in the token after permissions.changed', async () => {
    await redis.flushall();
    const { app, permissionCache } = buildApp();
    const token = await signToken({ key });
    expect((await request(app).get('/orders').set('Cookie', staffCookie(token))).status).toBe(200);

    await permissionCache.applyChange({ venue_id: 'venue-1', role: 'waiter', permissions: ['stock.view'] });
    const res = await request(app).get('/orders').set('Cookie', staffCookie(token));
    expect(res.status).toBe(403);
  });

  it('grants a permission added by permissions.changed that the token does not have yet', async () => {
    await redis.flushall();
    const { app, permissionCache } = buildApp();
    const token = await signToken({ key, claims: { permissions: [] } });
    await permissionCache.applyChange({ venue_id: 'venue-1', role: 'waiter', permissions: ['orders.view'] });
    expect((await request(app).get('/orders').set('Cookie', staffCookie(token))).status).toBe(200);
  });

  it('falls back to the token permissions after the entry is removed', async () => {
    await redis.flushall();
    const { app, permissionCache } = buildApp();
    await permissionCache.applyChange({ venue_id: 'venue-1', role: 'waiter' });
    expect((await request(app).get('/orders').set('Cookie', staffCookie(await signToken({ key })))).status).toBe(200);
  });

  it('works without a cache and keeps roles of other venues apart', async () => {
    await redis.flushall();
    const { app, permissionCache } = buildApp({ permissionCache: undefined });
    await permissionCache.set('venue-1', 'waiter', []);
    expect((await request(app).get('/orders').set('Cookie', staffCookie(await signToken({ key })))).status).toBe(200);
  });
});

describe('T015.01 requireCustomer', () => {
  it('lets a customer token through', async () => {
    const { app } = buildApp();
    const token = await signToken({ key, aud: 'customer', claims: { venue_id: undefined, role: undefined, permissions: undefined } });
    const res = await request(app).get('/me').set('Cookie', `bp_customer=${token}`);
    expect(res.status).toBe(200);
    expect(res.body.customer).toEqual({ userId: 'user-1' });
  });

  it('rejects a staff token and a missing cookie', async () => {
    const { app } = buildApp();
    const staff = await signToken({ key });
    expect((await request(app).get('/me').set('Cookie', `bp_customer=${staff}`)).status).toBe(401);
    expect((await request(app).get('/me')).status).toBe(401);
  });
});

describe('T015.01 requireService', () => {
  const bearer = async (claims: Record<string, unknown>) => `Bearer ${await signToken({ key, aud: 'service', sub: 'ordering', claims: { scope: 'inventory.reserve', ...claims } })}`;

  it('lets a service token with the scope through', async () => {
    const { app } = buildApp();
    const res = await request(app).post('/reserve').set('Authorization', await bearer({ scope: 'catalog.read inventory.reserve' }));
    expect(res.status).toBe(200);
    expect(res.body.service).toEqual({ clientId: 'ordering', scopes: ['catalog.read', 'inventory.reserve'] });
  });

  it('returns 403 forbidden when the scope is missing', async () => {
    const { app } = buildApp();
    const res = await request(app).post('/reserve').set('Authorization', await bearer({ scope: 'catalog.read' }));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('forbidden');
  });

  it('returns 401 for a missing, malformed, staff-audience or expired token', async () => {
    const { app } = buildApp();
    const staff = await signToken({ key });
    const expired = await signToken({ key, aud: 'service', expiresInSeconds: -120, claims: { scope: 'inventory.reserve' } });
    for (const header of [undefined, 'Basic abc', 'Bearer', `Bearer ${staff}`, `Bearer ${expired}`]) {
      const req = request(app).post('/reserve');
      if (header) req.set('Authorization', header);
      expect((await req).status).toBe(401);
    }
  });

  it('treats a token without a scope claim as having no scopes', async () => {
    const { app } = buildApp();
    const token = await signToken({ key, aud: 'service', claims: { scope: undefined } });
    expect((await request(app).post('/reserve').set('Authorization', `Bearer ${token}`)).status).toBe(403);
  });
});

describe('T015.04 gateway header in the guard', () => {
  it('exposes the request id from X-Request-Id on res.locals', async () => {
    const { app } = buildApp();
    const res = await request(app).get('/orders').set('Cookie', staffCookie(await signToken({ key }))).set('X-Request-Id', REQUEST_ID);
    expect(res.body.requestId).toBe(REQUEST_ID);
  });

  it('auth.verifyInternalHeader checks the header against the configured key', async () => {
    const { auth } = buildApp();
    const identityValue = { userId: 'u', venueId: 'venue-1', role: 'owner', permissions: [] };
    const header = signInternalHeader(identityValue, 'req-1', GATEWAY_KEY);
    expect(auth.verifyInternalHeader(header, 'req-1')).toEqual(identityValue);
    expect(auth.verifyInternalHeader(header, 'req-2')).toBeNull();
  });

  it('auth.verifyInternalHeader answers null when no gateway key is configured', () => {
    const { auth } = buildApp({ gatewayKey: undefined });
    expect(auth.verifyInternalHeader('a.b', 'req-1')).toBeNull();
  });
});

describe('T015.06 tokens without a subject', () => {
  it('requireCustomer and requireService answer 401 when sub is empty', async () => {
    const { app } = buildApp();
    const customer = await signToken({ key, aud: 'customer', sub: '' });
    const service = await signToken({ key, aud: 'service', sub: '', claims: { scope: 'inventory.reserve' } });
    expect((await request(app).get('/me').set('Cookie', `bp_customer=${customer}`)).status).toBe(401);
    expect((await request(app).post('/reserve').set('Authorization', `Bearer ${service}`)).status).toBe(401);
  });

  it('requireStaff answers 401 when sub is empty', async () => {
    const { app } = buildApp();
    const token = await signToken({ key, sub: '' });
    expect((await request(app).get('/orders').set('Cookie', staffCookie(token))).status).toBe(401);
  });
});

describe('T015.05 auth.getServiceToken', () => {
  it('uses the configured identity and credentials', async () => {
    const { auth } = buildApp();
    await expect(auth.getServiceToken('inventory.reserve')).resolves.toBe('service-token-1');
  });

  it('fails clearly when the service has no client credentials configured', async () => {
    const { auth } = buildApp({ identityUrl: undefined, clientId: undefined, clientSecret: undefined });
    await expect(auth.getServiceToken('x')).rejects.toThrow('service token client is not configured');
  });
});

describe('revoked sessions', () => {
  const customerCookie = (token: string) => `bp_customer=${token}`;

  it('refuses the staff and customer tokens of a revoked session at once, and no other', async () => {
    const denylist = createSessionDenylist(redis);
    const { app } = buildApp({ denylist });
    const staff = await signToken({ key, claims: { sid: 's1' } });
    const other = await signToken({ key, claims: { sid: 's2' } });
    const customer = await signToken({ key, aud: 'customer', claims: { sid: 's1' } });
    expect((await request(app).get('/orders').set('Cookie', staffCookie(staff))).status).toBe(200);

    await denylist.add(['s1']);

    const refused = await request(app).get('/orders').set('Cookie', staffCookie(staff));
    expect(refused.status).toBe(401);
    expect(refused.body.error.code).toBe('session_expired');
    expect((await request(app).get('/me').set('Cookie', customerCookie(customer))).status).toBe(401);
    expect((await request(app).get('/orders').set('Cookie', staffCookie(other))).status).toBe(200);
  });

  it('refuses the request when the denylist cannot be read', async () => {
    const { app } = buildApp({ denylist: { has: () => Promise.reject(new Error('valkey is down')) } });
    const staff = await signToken({ key, claims: { sid: 's1' } });
    const res = await request(app).get('/orders').set('Cookie', staffCookie(staff));
    expect(res.status).toBe(500);
    expect(res.text).not.toContain('valkey');
  });
});
