import express, { type Express } from 'express';
import { Redis } from 'ioredis';
import request from 'supertest';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { byBodyField, byIp, createValkeyStore, rateLimit } from '../src/http/rate-limit.js';

let container: StartedTestContainer;
let clientA: Redis;
let clientB: Redis;

beforeAll(async () => {
  container = await new GenericContainer('valkey/valkey:8-alpine').withExposedPorts(6379).start();
  const options = { host: container.getHost(), port: container.getMappedPort(6379) };
  clientA = new Redis(options);
  clientB = new Redis(options);
}, 180_000);

afterAll(async () => {
  clientA.disconnect();
  clientB.disconnect();
  await container.stop();
});

beforeEach(() => clientA.flushall());

function instance(client: Redis): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.post(
    '/login',
    rateLimit(createValkeyStore(client), [
      { name: 'login-ip', limit: 10, windowMs: 60_000, key: byIp },
      { name: 'login-email', limit: 3, windowMs: 900_000, key: byBodyField('email') },
    ]),
    (_req, res) => {
      res.status(401).json({ error: { code: 'invalid_credentials', message: 'Wrong email or password' } });
    },
  );
  return app;
}

describe('T037 rate limits shared by two instances on a real Valkey', () => {
  it('rejects the 11th attempt from one ip on either instance', async () => {
    const a = instance(clientA);
    const b = instance(clientB);
    for (let i = 0; i < 10; i += 1) {
      const app = i % 2 === 0 ? a : b;
      const res = await request(app).post('/login').set('X-Forwarded-For', '10.1.1.1').send({ email: `u${i}@bar.es` });
      expect(res.status).toBe(401);
    }
    const res = await request(b).post('/login').set('X-Forwarded-For', '10.1.1.1').send({ email: 'z@bar.es' });
    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(60);
    expect((await request(a).post('/login').set('X-Forwarded-For', '10.1.1.2').send({})).status).toBe(401);
  });

  it('counts an email across instances and ips', async () => {
    const a = instance(clientA);
    const b = instance(clientB);
    await request(a).post('/login').set('X-Forwarded-For', '10.2.0.1').send({ email: 'ana@bar.es' });
    await request(b).post('/login').set('X-Forwarded-For', '10.2.0.2').send({ email: 'ana@bar.es' });
    await request(a).post('/login').set('X-Forwarded-For', '10.2.0.3').send({ email: 'ana@bar.es' });
    const res = await request(b).post('/login').set('X-Forwarded-For', '10.2.0.4').send({ email: 'ana@bar.es' });
    expect(res.status).toBe(429);
  });

  it('expires the window in Valkey', async () => {
    const store = createValkeyStore(clientA);
    expect((await store.hit('k', 300)).count).toBe(1);
    expect((await store.hit('k', 300)).count).toBe(2);
    await new Promise((resolve) => setTimeout(resolve, 450));
    const after = await store.hit('k', 300);
    expect(after.count).toBe(1);
    expect(after.resetMs).toBeGreaterThan(0);
    expect(after.resetMs).toBeLessThanOrEqual(300);
  });

  it('undoes a hit in Valkey', async () => {
    const store = createValkeyStore(clientA);
    await store.hit('u', 60_000);
    await store.hit('u', 60_000);
    await store.undo('u');
    expect((await store.hit('u', 60_000)).count).toBe(2);
  });
});
