import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createService } from '../src/create-service.js';
import { AppError } from '../src/errors.js';

function build(ping: () => Promise<boolean> = () => Promise.resolve(true)) {
  return createService({
    serviceName: 'bp-test',
    logLevel: 'silent',
    ping,
    routes: (app) => {
      app.get('/boom', () => {
        throw new AppError('forbidden', 'Not allowed');
      });
      app.get('/crash', () => {
        throw new Error('secret SQL detail');
      });
    },
  });
}

describe('createService', () => {
  it('answers /healthz with status ok', async () => {
    const res = await request(build()).get('/healthz');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('answers /readyz with status ok when the database ping works', async () => {
    const res = await request(build()).get('/readyz');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('answers /readyz with 503 unavailable when the ping returns false', async () => {
    const res = await request(build(() => Promise.resolve(false))).get('/readyz');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable' });
  });

  it('answers /readyz with 503 unavailable when the ping throws', async () => {
    const res = await request(build(() => Promise.reject(new Error('down')))).get('/readyz');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable' });
  });

  it('returns 404 not_found for unknown routes', async () => {
    const res = await request(build()).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'not_found', message: 'Route not found' } });
  });

  it('maps a thrown AppError to {error:{code,message}}', async () => {
    const res = await request(build()).get('/boom');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: { code: 'forbidden', message: 'Not allowed' } });
  });

  it('hides the details of unexpected errors behind internal', async () => {
    const res = await request(build()).get('/crash');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'internal', message: 'Internal server error' } });
    expect(JSON.stringify(res.body)).not.toContain('SQL');
  });
});

describe('createService defaults', () => {
  it('creates an info logger when no logger or level is given', async () => {
    const app = createService({ serviceName: 'bp-test', ping: () => Promise.resolve(true) });
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const res = await request(app).get('/healthz');
    write.mockRestore();
    expect(res.status).toBe(200);
  });
});
