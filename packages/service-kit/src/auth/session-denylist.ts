/** Longer than any access token lives, so a revoked session stays refused until its token has expired. */
const KEPT_SECONDS = 60 * 60;
const keyOf = (sessionId: string) => `revoked:sid:${sessionId}`;

/** The two Valkey commands the denylist needs; an ioredis client fits. */
export interface DenylistStore {
  set(key: string, value: string, mode: 'EX', seconds: number): Promise<unknown>;
  exists(key: string): Promise<number>;
}

export interface SessionDenylist {
  /** Refuses every access token of these sessions from now on. */
  add(sessionIds: string[]): Promise<void>;
  /** A failure of Valkey rejects, so a guard that cannot check refuses the request. */
  has(sessionId: string): Promise<boolean>;
}

/** The revoked sessions every service and the gateway share in Valkey (ADR-006). */
export function createSessionDenylist(store: DenylistStore): SessionDenylist {
  return {
    async add(sessionIds) {
      await Promise.all(sessionIds.map((id) => store.set(keyOf(id), '1', 'EX', KEPT_SECONDS)));
    },
    async has(sessionId) {
      return (await store.exists(keyOf(sessionId))) === 1;
    },
  };
}
