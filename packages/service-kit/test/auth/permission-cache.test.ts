import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPermissionCache } from '../../src/auth/permission-cache.js';

let container: StartedTestContainer;
let client: Redis;

beforeAll(async () => {
  container = await new GenericContainer('valkey/valkey:8-alpine').withExposedPorts(6379).start();
  client = new Redis({ host: container.getHost(), port: container.getMappedPort(6379) });
}, 180_000);

afterAll(async () => {
  client.disconnect();
  await container.stop();
});

beforeEach(() => client.flushall());

describe('T015.03 permission cache on a real Valkey', () => {
  it('answers null when nothing is cached for the venue and role', async () => {
    expect(await createPermissionCache(client).get('venue-1', 'waiter')).toBeNull();
  });

  it('stores the permissions per venue and role', async () => {
    const cache = createPermissionCache(client);
    await cache.set('venue-1', 'waiter', ['orders.view']);
    await cache.set('venue-1', 'owner', ['orders.view', 'staff.manage']);
    await cache.set('venue-2', 'waiter', []);
    expect(await cache.get('venue-1', 'waiter')).toEqual(['orders.view']);
    expect(await cache.get('venue-1', 'owner')).toEqual(['orders.view', 'staff.manage']);
    expect(await cache.get('venue-2', 'waiter')).toEqual([]);
  });

  it('expires entries after the ttl', async () => {
    const cache = createPermissionCache(client, 1);
    await cache.set('venue-1', 'waiter', ['orders.view']);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(await cache.get('venue-1', 'waiter')).toBeNull();
  });

  it('permissions.changed with the new list replaces the cached one', async () => {
    const cache = createPermissionCache(client);
    await cache.set('venue-1', 'waiter', ['orders.view']);
    await cache.applyChange({ venue_id: 'venue-1', role: 'waiter', permissions: ['orders.view', 'orders.edit'] });
    expect(await cache.get('venue-1', 'waiter')).toEqual(['orders.view', 'orders.edit']);
  });

  it('permissions.changed without a list removes the cached entry', async () => {
    const cache = createPermissionCache(client);
    await cache.set('venue-1', 'waiter', ['orders.view']);
    await cache.applyChange({ venue_id: 'venue-1', role: 'waiter' });
    expect(await cache.get('venue-1', 'waiter')).toBeNull();
  });

  it('ignores a cached value that is not a list of strings', async () => {
    await client.set('perm:venue-1:waiter', '{"broken":true}');
    expect(await createPermissionCache(client).get('venue-1', 'waiter')).toBeNull();
    await client.set('perm:venue-1:waiter', 'not json');
    expect(await createPermissionCache(client).get('venue-1', 'waiter')).toBeNull();
  });
});
