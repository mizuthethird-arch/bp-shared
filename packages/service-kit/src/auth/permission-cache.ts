import type { Redis } from 'ioredis';

/** The permissions.changed event payload. Without `permissions` the cached entry is removed. */
export interface PermissionsChanged {
  venue_id: string;
  role: string;
  permissions?: string[];
}

export interface PermissionCache {
  get(venueId: string, role: string): Promise<string[] | null>;
  set(venueId: string, role: string, permissions: string[]): Promise<void>;
  /** Call this from the permissions.changed consumer. */
  applyChange(event: PermissionsChanged): Promise<void>;
}

const key = (venueId: string, role: string) => `perm:${venueId}:${role}`;

function parseList(value: string | null): string[] | null {
  if (value === null) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every((item) => typeof item === 'string') ? parsed : null;
  } catch {
    return null;
  }
}

/** Keeps the permission keys of each (venue, role) in Valkey so a change reaches every instance at once. */
export function createPermissionCache(client: Redis, ttlSeconds = 900): PermissionCache {
  const cache: PermissionCache = {
    async get(venueId, role) {
      return parseList(await client.get(key(venueId, role)));
    },
    async set(venueId, role, permissions) {
      await client.set(key(venueId, role), JSON.stringify(permissions), 'EX', ttlSeconds);
    },
    async applyChange(event) {
      if (event.permissions) await cache.set(event.venue_id, event.role, event.permissions);
      else await client.del(key(event.venue_id, event.role));
    },
  };
  return cache;
}
