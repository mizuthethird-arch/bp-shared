import { describe, expect, it } from 'vitest';
import { createSessionDenylist } from '../../src/auth/session-denylist.js';

function fakeStore() {
  const keys = new Map<string, number>();
  return {
    keys,
    set: (key: string, _value: string, _mode: 'EX', seconds: number) => Promise.resolve(void keys.set(key, seconds)),
    exists: (key: string) => Promise.resolve(keys.has(key) ? 1 : 0),
  };
}

describe('session denylist', () => {
  it('remembers each revoked session for an hour', async () => {
    const store = fakeStore();
    const denylist = createSessionDenylist(store);
    await denylist.add(['a', 'b']);
    expect([...store.keys]).toEqual([
      ['revoked:sid:a', 3600],
      ['revoked:sid:b', 3600],
    ]);
    expect(await denylist.has('a')).toBe(true);
    expect(await denylist.has('c')).toBe(false);
  });

  it('adds nothing for no sessions and passes on a store failure', async () => {
    const store = fakeStore();
    await createSessionDenylist(store).add([]);
    expect(store.keys.size).toBe(0);
    const broken = createSessionDenylist({ ...store, exists: () => Promise.reject(new Error('down')) });
    await expect(broken.has('a')).rejects.toThrow('down');
  });
});
