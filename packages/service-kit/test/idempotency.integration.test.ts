import { MySqlContainer, type StartedMySqlContainer } from '@testcontainers/mysql';
import type { RowDataPacket } from 'mysql2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createService } from '../src/create-service.js';
import { createPool, type DbPool } from '../src/db.js';
import { idempotent } from '../src/http/idempotency.js';

let container: StartedMySqlContainer;
let pool: DbPool;
let handlerRuns = 0;

beforeAll(async () => {
  container = await new MySqlContainer('mysql:8.4').start();
  pool = createPool({
    DB_HOST: container.getHost(),
    DB_PORT: container.getPort(),
    DB_USER: container.getUsername(),
    DB_PASSWORD: container.getUserPassword(),
    DB_NAME: container.getDatabase(),
    DB_CONNECTION_LIMIT: 8,
  });
  await pool.query(
    'CREATE TABLE idempotency_keys (`key` VARCHAR(100) NOT NULL, scope VARCHAR(100) NOT NULL, request_hash CHAR(64) NOT NULL, response JSON NULL, expires_at DATETIME(3) NOT NULL, PRIMARY KEY (`key`, scope))',
  );
  await pool.query('CREATE TABLE things (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50) NOT NULL)');
}, 180_000);

afterAll(async () => {
  await pool.end();
  await container.stop();
});

beforeEach(async () => {
  handlerRuns = 0;
  await pool.query('DELETE FROM idempotency_keys');
  await pool.query('DELETE FROM things');
});

function build() {
  return createService({
    serviceName: 'bp-test',
    logLevel: 'silent',
    ping: () => Promise.resolve(true),
    routes: (app) => {
      app.post(
        '/things',
        idempotent(pool, 'things.create', async (req, tx) => {
          handlerRuns += 1;
          await new Promise((resolve) => setTimeout(resolve, 100));
          await tx.query('INSERT INTO things (name) VALUES (?)', [req.body.name]);
          return { status: 201, body: { name: req.body.name, run: handlerRuns } };
        }),
      );
      app.post(
        '/ping-once',
        idempotent(pool, 'things.ping', () => Promise.resolve({ status: 200, body: { ok: true } })),
      );
      app.post(
        '/fail',
        idempotent(pool, 'things.fail', async (_req, tx) => {
          await tx.query("INSERT INTO things (name) VALUES ('lost')");
          throw new Error('boom');
        }),
      );
    },
  });
}

async function count(): Promise<number> {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT COUNT(*) AS n FROM things');
  return Number(rows[0]?.['n']);
}

describe('idempotent', () => {
  it('runs the handler once and stores the response', async () => {
    const res = await request(build()).post('/things').set('Idempotency-Key', 'k1').send({ name: 'a' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ name: 'a', run: 1 });
    const [rows] = await pool.query<RowDataPacket[]>('SELECT * FROM idempotency_keys');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.['scope']).toBe('things.create');
  });

  it('replays the stored status and body for the same key and body', async () => {
    const app = build();
    await request(app).post('/things').set('Idempotency-Key', 'k1').send({ name: 'a' });
    const second = await request(app).post('/things').set('Idempotency-Key', 'k1').send({ name: 'a' });
    expect(second.status).toBe(201);
    expect(second.body).toEqual({ name: 'a', run: 1 });
    expect(handlerRuns).toBe(1);
    expect(await count()).toBe(1);
  });

  it('answers 422 idempotency_key_reused when the same key comes with another body', async () => {
    const app = build();
    await request(app).post('/things').set('Idempotency-Key', 'k1').send({ name: 'a' });
    const second = await request(app).post('/things').set('Idempotency-Key', 'k1').send({ name: 'b' });
    expect(second.status).toBe(422);
    expect(second.body.error.code).toBe('idempotency_key_reused');
    expect(await count()).toBe(1);
  });

  it('runs the handler once when two calls with the same key arrive together', async () => {
    const app = build();
    const [a, b] = await Promise.all([
      request(app).post('/things').set('Idempotency-Key', 'k1').send({ name: 'a' }),
      request(app).post('/things').set('Idempotency-Key', 'k1').send({ name: 'a' }),
    ]);
    expect(handlerRuns).toBe(1);
    expect(a.status).toBe(201);
    expect(b.body).toEqual(a.body);
    expect(await count()).toBe(1);
  });

  it('keeps keys apart by scope', async () => {
    await pool.query(
      "INSERT INTO idempotency_keys (`key`, scope, request_hash, response, expires_at) VALUES ('k1', 'other.scope', 'x', '{}', DATE_ADD(NOW(3), INTERVAL 1 DAY))",
    );
    const res = await request(build()).post('/things').set('Idempotency-Key', 'k1').send({ name: 'a' });
    expect(res.status).toBe(201);
    expect(handlerRuns).toBe(1);
  });

  it('answers 400 bad_request when the Idempotency-Key header is missing', async () => {
    const res = await request(build()).post('/things').send({ name: 'a' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('bad_request');
    expect(handlerRuns).toBe(0);
  });

  it('answers 400 bad_request when the key is longer than 100 characters', async () => {
    const res = await request(build()).post('/things').set('Idempotency-Key', 'k'.repeat(101)).send({ name: 'a' });
    expect(res.status).toBe(400);
  });

  it('rolls back the business change and the key when the handler throws', async () => {
    const res = await request(build()).post('/fail').set('Idempotency-Key', 'k1').send({});
    expect(res.status).toBe(500);
    expect(await count()).toBe(0);
    const [rows] = await pool.query<RowDataPacket[]>('SELECT * FROM idempotency_keys');
    expect(rows).toHaveLength(0);
  });

  it('runs the handler again when the stored key has expired', async () => {
    const app = build();
    await request(app).post('/things').set('Idempotency-Key', 'k1').send({ name: 'a' });
    await pool.query('UPDATE idempotency_keys SET expires_at = DATE_SUB(NOW(3), INTERVAL 1 SECOND)');
    const second = await request(app).post('/things').set('Idempotency-Key', 'k1').send({ name: 'a' });
    expect(second.body.run).toBe(2);
    expect(await count()).toBe(2);
  });

  it('accepts a request without a body', async () => {
    const res = await request(build()).post('/ping-once').set('Idempotency-Key', 'k1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});
