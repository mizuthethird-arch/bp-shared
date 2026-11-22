import { describe, expect, it, vi } from 'vitest';

const createMysqlPool = vi.fn((options: unknown) => ({ options }));
vi.mock('mysql2/promise', () => ({ createPool: (options: unknown) => createMysqlPool(options) }));

const { createPool, pingDb, withTransaction } = await import('../src/db.js');

function fakeConnection(failWith?: Error) {
  const calls: string[] = [];
  return {
    calls,
    conn: {
      beginTransaction: () => Promise.resolve(void calls.push('begin')),
      commit: () => Promise.resolve(void calls.push('commit')),
      rollback: () => Promise.resolve(void calls.push('rollback')),
      release: () => void calls.push('release'),
    },
    work: () => (failWith ? Promise.reject(failWith) : Promise.resolve('done')),
  };
}

function poolWith(conn: unknown) {
  return { getConnection: () => Promise.resolve(conn) } as never;
}

describe('createPool', () => {
  it('maps the DB_* settings to mysql2 options', () => {
    createPool({
      DB_HOST: 'db',
      DB_PORT: 3307,
      DB_USER: 'u',
      DB_PASSWORD: 'p',
      DB_NAME: 'n',
      DB_CONNECTION_LIMIT: 4,
    });
    expect(createMysqlPool).toHaveBeenCalledWith(
      expect.objectContaining({ host: 'db', port: 3307, user: 'u', password: 'p', database: 'n', connectionLimit: 4 }),
    );
  });
});

describe('pingDb', () => {
  it('is true when SELECT 1 works', async () => {
    const query = vi.fn().mockResolvedValue([[]]);
    expect(await pingDb({ query } as never)).toBe(true);
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('is false when SELECT 1 fails', async () => {
    expect(await pingDb({ query: () => Promise.reject(new Error('down')) } as never)).toBe(false);
  });
});

describe('withTransaction', () => {
  it('commits and releases when the work succeeds', async () => {
    const { calls, conn, work } = fakeConnection();
    expect(await withTransaction(poolWith(conn), work)).toBe('done');
    expect(calls).toEqual(['begin', 'commit', 'release']);
  });

  it('rolls back, releases and rethrows when the work fails', async () => {
    const { calls, conn, work } = fakeConnection(new Error('boom'));
    await expect(withTransaction(poolWith(conn), work)).rejects.toThrow('boom');
    expect(calls).toEqual(['begin', 'rollback', 'release']);
  });
});
