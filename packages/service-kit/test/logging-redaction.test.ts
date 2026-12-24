import { createHash } from 'node:crypto';
import { Writable } from 'node:stream';
import { logs } from '@opentelemetry/api';
import { InMemoryLogRecordExporter, LoggerProvider, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createService } from '../src/create-service.js';
import { createLogger } from '../src/logging.js';

interface Line {
  msg: string;
  req: { id: string; method: string; url: string; query: Record<string, unknown>; headers: Record<string, string> };
  res: { statusCode: number };
  err: { message: string; stack: string };
  [field: string]: unknown;
}

/** A long token that is the same in every run and never appears in this file. */
const secret = (name: string) => createHash('sha256').update(name).digest('base64url');

const TOKEN = secret('token');
const TABLE_ID = '7d0c2a54-3f0e-4a43-9a51-0d5a2f4f6c11';
const REQUEST_ID = '2b2c0f56-6f67-4d5b-9d3b-6b3b0a0f6b11';

const HIDDEN_HEADERS = {
  'x-bp-identity': [secret('head'), secret('claims'), secret('sign')].join('.'),
  'x-csrf-token': secret('csrf'),
  'x-tracking-token': secret('tracking'),
  'x-pin-confirmation': secret('pin'),
  'x-api-key': secret('api key'),
  'x-hub-signature-256': `sha256=${secret('hub')}`,
  authorization: `Bearer ${secret('bearer')}`,
  cookie: `bp_session=${secret('session')}; lang=gl`,
  'x-forwarded-for': '203.0.113.7, 198.51.100.4',
  'x-real-ip': '198.51.100.23',
};
const SET_COOKIE = secret('set-cookie');
const HIDDEN_VALUES = [
  ...['head', 'claims', 'sign', 'csrf', 'tracking', 'pin', 'api key', 'hub', 'bearer', 'session'].map(secret),
  '203.0.113.7',
  '198.51.100.4',
  '198.51.100.23',
  SET_COOKIE,
];

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  const logger = createLogger('info', stream);
  return {
    logger,
    text: () => lines.join(''),
    parsed: () => lines.map((line) => JSON.parse(line) as Line),
  };
}

function service() {
  const log = capture();
  const app = createService({
    serviceName: 'bp-test',
    logger: log.logger,
    ping: () => Promise.resolve(true),
    routes: (routes) => {
      routes.get('/api/v1/orders', (_req, res) => {
        res.cookie('bp_session', SET_COOKIE).json({ ok: true });
      });
      routes.get('/api/v1/broken', (_req, res) => {
        res.cookie('bp_session', SET_COOKIE);
        throw new Error('stock did not answer');
      });
      routes.get('/api/v1/qr/:token/orders', (_req, res) => {
        res.json({ ok: true });
      });
    },
  });
  const line = (msg: string) => {
    const found = log.parsed().find((entry) => entry.msg === msg);
    if (found === undefined) throw new Error(`no "${msg}" line in ${log.text()}`);
    return found;
  };
  return { app, line, text: log.text };
}

function expectHidden(text: string, values: string[]) {
  expect(values.filter((value) => text.includes(value))).toEqual([]);
}

/** Logs an error the way the error handler does and returns its line. */
function logError(err: Error) {
  const { logger, text, parsed } = capture();
  logger.error({ err }, 'unhandled request error');
  return { text: text(), err: (parsed()[0] as Line).err };
}

describe('headers of a request', () => {
  it('hides the secret headers on the line of a 200 and keeps what identifies the request', async () => {
    const { app, line, text } = service();
    await request(app).get('/api/v1/orders').set(HIDDEN_HEADERS).set('X-Request-Id', REQUEST_ID).expect(200);
    expectHidden(text(), HIDDEN_VALUES);
    const { req, res } = line('request completed');
    expect(req).toMatchObject({ id: REQUEST_ID, method: 'GET', url: '/api/v1/orders' });
    expect(res.statusCode).toBe(200);
  });

  it('hides the secret headers on the lines of a 500 and keeps the error', async () => {
    const { app, line, text } = service();
    await request(app).get('/api/v1/broken').set(HIDDEN_HEADERS).set('X-Request-Id', REQUEST_ID).expect(500);
    expectHidden(text(), HIDDEN_VALUES);
    const { req, err } = line('unhandled request error');
    expect(req).toMatchObject({ id: REQUEST_ID, method: 'GET', url: '/api/v1/broken' });
    expect(err.message).toBe('stock did not answer');
    expect(err.stack).toContain('logging-redaction.test.ts');
    expect(line('request errored').res.statusCode).toBe(500);
  });

  it('hides a secret URL in the referer', async () => {
    const { app, text } = service();
    await request(app).get('/api/v1/orders').set('Referer', `https://bar.example/qr/${TOKEN}`);
    expectHidden(text(), [TOKEN]);
  });
});

describe('secrets in the path', () => {
  it.each([
    ['/api/v1/qr/', ''],
    ['/api/v1/qr/', '/orders'],
    ['/internal/qr/', ''],
    ['/internal/qr/', '?lang=gl'],
    ['/share/', ''],
    ['/share-links/', '/open'],
    ['/data-exports/', ''],
    ['/api/v1/data-exports/', '/file'],
  ])('hides the token of %s<token>%s and keeps the rest', async (before, after) => {
    const { app, line, text } = service();
    await request(app).get(`${before}${TOKEN}${after}`);
    expectHidden(text(), [TOKEN]);
    expect(line('request completed').req.url).toBe(`${before}[REDACTED]${after}`);
  });

  it.each([`/api/v1/tables/${TABLE_ID}/qr`, `/api/v1/tables/${TABLE_ID}/qr?format=svg`])(
    'keeps %s whole',
    async (path) => {
      const { app, line } = service();
      await request(app).get(path);
      expect(line('request completed').req.url).toBe(path);
    },
  );
});

describe('secrets in the query', () => {
  it.each(['token', 'code', 'csrf', 'signature'])('hides %s in the URL and in the parsed query', async (name) => {
    const { app, line, text } = service();
    await request(app).get(`/api/v1/orders?lang=gl&${name}=${TOKEN}&postcode=15001`);
    expectHidden(text(), [TOKEN]);
    const { req } = line('request completed');
    expect(req.url).toBe(`/api/v1/orders?lang=gl&${name}=[REDACTED]&postcode=15001`);
    expect(req.query).toEqual({ lang: 'gl', [name]: '[REDACTED]', postcode: '15001' });
  });
});

describe('errors', () => {
  const leaking = () => new Error(`GET http://booking:3000/internal/qr/${TOKEN} failed`);

  it('hides a secret URL in the message and in the stack, and keeps the rest', () => {
    const { text, err } = logError(leaking());
    expectHidden(text, [TOKEN]);
    expect(err.message).toBe('GET http://booking:3000/internal/qr/[REDACTED] failed');
    expect(err.stack).toContain('GET http://booking:3000/internal/qr/[REDACTED] failed');
    expect(err.stack).toContain('logging-redaction.test.ts');
  });

  it('hides a secret query value in the message and keeps the words after it', () => {
    const { text, err } = logError(new Error(`GET http://booking:3000/orders?token=${TOKEN}&page=2 failed`));
    expectHidden(text, [TOKEN]);
    expect(err.message).toBe('GET http://booking:3000/orders?token=[REDACTED]&page=2 failed');
  });

  it('hides a bearer token in the message', () => {
    const { text, err } = logError(new Error(`payments refused Bearer ${TOKEN} with 401`));
    expectHidden(text, [TOKEN]);
    expect(err.message).toMatch(/^payments refused .*\[REDACTED\] with 401$/);
  });

  it('hides the secrets of a cause', () => {
    const { text, err } = logError(new Error('booking did not answer', { cause: leaking() }));
    expectHidden(text, [TOKEN]);
    expect(err.message).toContain('booking did not answer');
  });

  it('hides the secrets of every error of an AggregateError', () => {
    const withHeaders = Object.assign(new Error('second'), { headers: { 'X-Api-Key': TOKEN } });
    const { text, err } = logError(new AggregateError([leaking(), withHeaders], 'both calls failed'));
    expectHidden(text, [TOKEN]);
    expect(err.message).toContain('both calls failed');
    expect(text).toContain('second');
  });

  it.each([
    ['config', { config: { headers: { 'X-BP-Identity': TOKEN, Accept: 'text/csv' } } }],
    ['request', { request: { headers: { 'X-CSRF-Token': TOKEN, Accept: 'text/csv' } } }],
    ['response', { response: { headers: { 'Set-Cookie': [`sid=${TOKEN}`], Accept: 'text/csv' } } }],
    ['deep', { calls: [{ options: { http: { headers: { 'X-Tracking-Token': TOKEN, Accept: 'text/csv' } } } }] }],
  ])('hides the headers an error carries in %s', (_place, fields) => {
    const { text } = logError(Object.assign(new Error('call failed'), fields));
    expectHidden(text, [TOKEN]);
    expect(text).toContain('text/csv');
  });
});

describe('any other line', () => {
  it('hides the value after a secret name in a flat list of headers', () => {
    const { logger, parsed } = capture();
    logger.info({ upstream: { rawHeaders: ['X-CSRF-Token', TOKEN, 'Accept', '*/*', 'x-bp-identity', TOKEN] } }, 'call');
    expect(parsed()[0]?.['upstream']).toEqual({
      rawHeaders: ['X-CSRF-Token', '[REDACTED]', 'Accept', '*/*', 'x-bp-identity', '[REDACTED]'],
    });
  });

  it('hides a secret URL in the message of the line', () => {
    const { logger, parsed } = capture();
    logger.info(`calling /internal/qr/${TOKEN} again`);
    expect(parsed()[0]?.msg).toBe('calling /internal/qr/[REDACTED] again');
  });

  it('hides the secrets bound to a child logger and keeps its other fields', () => {
    const { logger, text, parsed } = capture();
    const child = logger.child({
      orderId: 'o-1',
      headers: { 'X-BP-Identity': TOKEN },
      call: { url: `/api/v1/qr/${TOKEN}/orders` },
    });
    child.info('from the child');
    expectHidden(text(), [TOKEN]);
    expect(parsed()[0]).toMatchObject({ orderId: 'o-1', call: { url: '/api/v1/qr/[REDACTED]/orders' } });
  });

  it('keeps ordinary fields as they are', () => {
    const { logger, parsed } = capture();
    const fields = {
      orderId: 'o-1',
      statusCode: 201,
      count: 0,
      paid: false,
      table: null,
      shipping: 'pickup',
      tags: ['terrace', 'lunch'],
      lines: [{ name: 'Pulpo á feira', qty: 2 }],
    };
    logger.info(fields, 'order saved');
    expect(parsed()[0]).toMatchObject({ ...fields, msg: 'order saved', level: 30 });
  });
});

describe('lines sent to OpenTelemetry', () => {
  it('carry no secret of a request that fails', async () => {
    const exporter = new InMemoryLogRecordExporter();
    const provider = new LoggerProvider({ processors: [new SimpleLogRecordProcessor({ exporter })] });
    logs.setGlobalLoggerProvider(provider);
    try {
      const { app } = service();
      await request(app).get(`/api/v1/broken?token=${TOKEN}`).set(HIDDEN_HEADERS).expect(500);
      await provider.forceFlush();
      const records = exporter.getFinishedLogRecords().map(({ body, attributes }) => ({ body, attributes }));
      expect(records.map((record) => record.body)).toContain('unhandled request error');
      expectHidden(JSON.stringify(records), [...HIDDEN_VALUES, TOKEN]);
    } finally {
      logs.disable();
    }
  });
});
