import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectMatchesOpenApi, startMysql, type MysqlHandle } from '../src/index.js';

let mysql: MysqlHandle;

beforeAll(async () => {
  mysql = await startMysql();
});
afterAll(() => mysql.stop());

describe('sample: a route on a real MySQL, checked against its contract', () => {
  it('GET /venue/status answers 401 as the contract says', async () => {
    const db = await mysql.createDatabase();
    const app = express();
    app.get('/venue/status', async (_req, res) => {
      await db.pool.query('SELECT 1');
      res.status(401).json({ error: { code: 'unauthorized', message: 'No session' } });
    });
    const res = await request(app).get('/venue/status');
    expectMatchesOpenApi(res, 'venue', 'venueStatus');
    expect(res.status).toBe(401);
    await db.drop();
  });
});
