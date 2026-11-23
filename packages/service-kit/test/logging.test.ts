import { Writable } from 'node:stream';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createService } from '../src/create-service.js';
import { createLogger } from '../src/logging.js';

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  return { lines, stream };
}

describe('createLogger redaction', () => {
  it.each(['password', 'pin', 'token', 'code', 'cookie', 'authorization'])(
    'hides %s at the top level and when nested',
    (key) => {
      const { lines, stream } = capture();
      const logger = createLogger('info', stream);
      logger.info({ [key]: 'leak-me', user: { [key]: 'leak-me' } }, 'test');
      expect(lines.join('')).not.toContain('leak-me');
      expect(lines.join('')).toContain('[REDACTED]');
    },
  );

  it('hides request headers and the set-cookie response header', () => {
    const { lines, stream } = capture();
    const logger = createLogger('info', stream);
    logger.info(
      { req: { headers: { authorization: 'Bearer leak-me', cookie: 'sid=leak-me' } }, res: { headers: { 'set-cookie': 'sid=leak-me' } } },
      'test',
    );
    expect(lines.join('')).not.toContain('leak-me');
  });

  it('keeps ordinary fields', () => {
    const { lines, stream } = capture();
    createLogger('info', stream).info({ orderId: 'o-1' }, 'test');
    expect(lines.join('')).toContain('o-1');
  });
});

describe('request id and helmet', () => {
  const app = createService({
    serviceName: 'bp-test',
    logLevel: 'silent',
    ping: () => Promise.resolve(true),
  });

  it('reuses an incoming X-Request-Id that is a UUID', async () => {
    const id = '2b2c0f56-6f67-4d5b-9d3b-6b3b0a0f6b11';
    const res = await request(app).get('/healthz').set('X-Request-Id', id);
    expect(res.headers['x-request-id']).toBe(id);
  });

  it('creates a new id when the incoming one is not a UUID', async () => {
    const res = await request(app).get('/healthz').set('X-Request-Id', 'not-a-uuid');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers['x-request-id']).not.toBe('not-a-uuid');
  });

  it('creates an id when none is sent', async () => {
    const res = await request(app).get('/healthz');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('sets helmet headers and hides x-powered-by', async () => {
    const res = await request(app).get('/healthz');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('writes one request log line with the request id', async () => {
    const { lines, stream } = capture();
    const logged = createService({
      serviceName: 'bp-test',
      logger: createLogger('info', stream),
      ping: () => Promise.resolve(true),
    });
    await request(logged).get('/healthz');
    expect(lines.join('')).toContain('"req"');
  });

  it.each(['/share-links/abc123secret', '/share/abc123secret?x=1'])('keeps the token of %s out of the request log', async (path) => {
    const { lines, stream } = capture();
    const logged = createService({
      serviceName: 'bp-test',
      logger: createLogger('info', stream),
      ping: () => Promise.resolve(true),
    });
    await request(logged).get(path);
    expect(lines.join('')).not.toContain('abc123secret');
    expect(lines.join('')).toContain('[REDACTED]');
  });
});
