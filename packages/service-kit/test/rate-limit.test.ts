import express, { type Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  byBodyField,
  byIp,
  createMemoryStore,
  hashKey,
  rateLimit,
  type RateLimitStore,
} from '../src/http/rate-limit.js';

function appWith(store: RateLimitStore, rules: Parameters<typeof rateLimit>[1]): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.post('/x', rateLimit(store, rules), (req, res) => {
    res.status(req.query['fail'] === '1' ? 401 : 202).json({ status: 'done' });
  });
  return app;
}

describe('T037 memory store', () => {
  it('counts hits per key and resets after the window', () => {
    let now = 1_000;
    const store = createMemoryStore(() => now);
    return (async () => {
      expect(await store.hit('a', 1_000)).toEqual({ count: 1, resetMs: 1_000 });
      now = 1_400;
      expect(await store.hit('a', 1_000)).toEqual({ count: 2, resetMs: 600 });
      expect(await store.hit('b', 1_000)).toEqual({ count: 1, resetMs: 1_000 });
      now = 2_000;
      expect(await store.hit('a', 1_000)).toEqual({ count: 1, resetMs: 1_000 });
      await store.undo('a');
      expect(await store.hit('a', 1_000)).toEqual({ count: 1, resetMs: 1_000 });
      await store.undo('missing');
      expect(await store.hit('missing', 1_000)).toEqual({ count: 1, resetMs: 1_000 });
    })();
  });
});

describe('T037 rateLimit', () => {
  it('lets the limit through and answers the next one with 429 rate_limited and Retry-After', async () => {
    const app = appWith(createMemoryStore(), [{ name: 'ip', limit: 2, windowMs: 60_000, key: byIp }]);
    expect((await request(app).post('/x')).status).toBe(202);
    expect((await request(app).post('/x')).status).toBe(202);
    const res = await request(app).post('/x');
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBe('60');
    expect(res.body).toEqual({ error: { code: 'rate_limited', message: 'Too many requests. Try again later.' } });
  });

  it('keys by the client ip behind one trusted proxy', async () => {
    const app = appWith(createMemoryStore(), [{ name: 'ip', limit: 1, windowMs: 60_000, key: byIp }]);
    expect((await request(app).post('/x').set('X-Forwarded-For', '10.0.0.1')).status).toBe(202);
    expect((await request(app).post('/x').set('X-Forwarded-For', '10.0.0.2')).status).toBe(202);
    expect((await request(app).post('/x').set('X-Forwarded-For', '10.0.0.1')).status).toBe(429);
  });

  it('keys by a body field, lower-cased and trimmed, and skips the rule when the field is missing', async () => {
    const app = appWith(createMemoryStore(), [
      { name: 'email', limit: 1, windowMs: 60_000, key: byBodyField('email') },
    ]);
    expect((await request(app).post('/x').send({ email: 'Ana@Bar.es ' })).status).toBe(202);
    expect((await request(app).post('/x').send({ email: 'ana@bar.es' })).status).toBe(429);
    expect((await request(app).post('/x').send({ email: 'luis@bar.es' })).status).toBe(202);
    expect((await request(app).post('/x').send({})).status).toBe(202);
    expect((await request(app).post('/x').send({ email: 42 })).status).toBe(202);
    expect((await request(app).post('/x')).status).toBe(202);
  });

  it('rejects when any rule is over, with the longest wait in Retry-After', async () => {
    let now = 0;
    const store = createMemoryStore(() => now);
    const app = appWith(store, [
      { name: 'ip', limit: 5, windowMs: 10_000, key: byIp },
      { name: 'email', limit: 1, windowMs: 3_600_000, key: byBodyField('email') },
    ]);
    expect((await request(app).post('/x').send({ email: 'a@b.es' })).status).toBe(202);
    now = 500;
    const res = await request(app).post('/x').send({ email: 'a@b.es' });
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBe('3600');
  });

  it('stores hashes, never the raw ip or email', async () => {
    const keys: string[] = [];
    const store: RateLimitStore = {
      hit: (key) => {
        keys.push(key);
        return Promise.resolve({ count: 1, resetMs: 1 });
      },
      undo: () => Promise.resolve(),
    };
    const app = appWith(store, [
      { name: 'ip', limit: 5, windowMs: 1_000, key: byIp },
      { name: 'email', limit: 5, windowMs: 1_000, key: byBodyField('email') },
    ]);
    await request(app).post('/x').set('X-Forwarded-For', '10.0.0.9').send({ email: 'ana@bar.es' });
    expect(keys).toEqual([`ip:${hashKey('10.0.0.9')}`, `email:${hashKey('ana@bar.es')}`]);
    expect(keys.join()).not.toContain('ana@bar.es');
  });

  it('with failuresOnly counts only answers of 400 and above', async () => {
    const app = appWith(createMemoryStore(), [
      { name: 'ip', limit: 2, windowMs: 60_000, key: byIp, failuresOnly: true },
    ]);
    for (let i = 0; i < 5; i += 1) expect((await request(app).post('/x')).status).toBe(202);
    expect((await request(app).post('/x?fail=1')).status).toBe(401);
    expect((await request(app).post('/x?fail=1')).status).toBe(401);
    expect((await request(app).post('/x')).status).toBe(429);
  });

  it('ignores a store failure while undoing a success', async () => {
    const store: RateLimitStore = {
      hit: () => Promise.resolve({ count: 1, resetMs: 1 }),
      undo: () => Promise.reject(new Error('valkey down')),
    };
    const app = appWith(store, [{ name: 'ip', limit: 1, windowMs: 1_000, key: byIp, failuresOnly: true }]);
    expect((await request(app).post('/x')).status).toBe(202);
  });

  it('passes a store failure to the error handler', async () => {
    const store: RateLimitStore = { hit: () => Promise.reject(new Error('valkey down')), undo: () => Promise.resolve() };
    const app = appWith(store, [{ name: 'ip', limit: 1, windowMs: 1_000, key: byIp }]);
    expect((await request(app).post('/x')).status).toBe(500);
  });
});
