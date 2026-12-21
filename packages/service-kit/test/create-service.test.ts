import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createService } from '../src/create-service.js';
import { AppError } from '../src/errors.js';
import { rawBodyOf } from '../src/index.js';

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

describe('health contract', () => {
  it('answers /api/health-check like /healthz for the legacy Docker HEALTHCHECK', async () => {
    const res = await request(build()).get('/api/health-check');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  function buildWithBroker(pingBroker: () => Promise<boolean>) {
    return createService({ serviceName: 'bp-test', logLevel: 'silent', ping: () => Promise.resolve(true), pingBroker });
  }

  it('answers /readyz 200 when MySQL and RabbitMQ both answer', async () => {
    const res = await request(buildWithBroker(() => Promise.resolve(true))).get('/readyz');
    expect(res.status).toBe(200);
  });

  it('answers /readyz 503 when RabbitMQ does not answer', async () => {
    const res = await request(buildWithBroker(() => Promise.resolve(false))).get('/readyz');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable' });
  });

  it('answers /readyz 503 when the RabbitMQ ping throws', async () => {
    const res = await request(buildWithBroker(() => Promise.reject(new Error('down')))).get('/readyz');
    expect(res.status).toBe(503);
  });

  it('does not call the RabbitMQ ping when MySQL is down', async () => {
    const pingBroker = vi.fn(() => Promise.resolve(true));
    const app = createService({ serviceName: 'bp-test', logLevel: 'silent', ping: () => Promise.resolve(false), pingBroker });
    const res = await request(app).get('/readyz');
    expect(res.status).toBe(503);
    expect(pingBroker).not.toHaveBeenCalled();
  });
});

describe('T037 trust proxy', () => {
  function ipApp(trustProxy?: number | string[]) {
    return createService({
      serviceName: 'bp-test',
      logLevel: 'silent',
      ping: () => Promise.resolve(true),
      trustProxy,
      routes: (app) => {
        app.get('/ip', (req, res) => {
          res.json({ ip: req.ip });
        });
      },
    });
  }

  it('trusts one proxy hop by default', async () => {
    const res = await request(ipApp()).get('/ip').set('X-Forwarded-For', '203.0.113.7, 10.0.0.2');
    expect(res.body.ip).toBe('10.0.0.2');
  });

  it('uses the configured hop count', async () => {
    const res = await request(ipApp(2)).get('/ip').set('X-Forwarded-For', '203.0.113.7, 10.0.0.2');
    expect(res.body.ip).toBe('203.0.113.7');
  });
});

describe('createService raw body', () => {
  const app = createService({
    serviceName: 'bp-test',
    logLevel: 'silent',
    ping: () => Promise.resolve(true),
    routes: (routes) => {
      routes.post('/hook', (req, res) => {
        res.json({ raw: rawBodyOf(req), parsed: req.body });
      });
    },
  });

  it('keeps the exact JSON bytes next to the parsed body, for webhook signatures', async () => {
    const text = '{"b": 1,  "a":"x"}';
    const res = await request(app).post('/hook').set('Content-Type', 'application/json').send(text);
    expect(res.body).toEqual({ raw: text, parsed: { b: 1, a: 'x' } });
  });

  it('answers an empty string when there was no JSON body', async () => {
    const res = await request(app).post('/hook');
    expect(res.body.raw).toBe('');
  });
});
