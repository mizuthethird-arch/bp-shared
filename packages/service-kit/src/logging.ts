import { randomUUID } from 'node:crypto';
import type { Writable } from 'node:stream';
import { trace } from '@opentelemetry/api';
import type { RequestHandler } from 'express';
import { pino, type LevelWithSilent, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';

const REDACTED_KEYS = ['password', 'pin', 'token', 'code', 'cookie', 'authorization'];

const redactPaths = [
  ...REDACTED_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The trace_id and span_id of the active span, so a log line in Loki links to its trace in Tempo. */
function traceIds(): { trace_id?: string; span_id?: string } {
  const span = trace.getActiveSpan();
  if (!span) return {};
  const { traceId, spanId } = span.spanContext();
  return { trace_id: traceId, span_id: spanId };
}

/** A pino logger that replaces secrets (password, pin, token, code, cookie, authorization) with [REDACTED]. */
export function createLogger(level: LevelWithSilent, destination?: Writable): Logger {
  return pino(
    {
      level,
      redact: { paths: redactPaths, censor: '[REDACTED]' },
      timestamp: pino.stdTimeFunctions.isoTime,
      mixin: traceIds,
    },
    destination,
  );
}

/** Request logging middleware. Keeps an incoming X-Request-Id when it is a UUID, otherwise creates one, and echoes it back. */
export function httpLogger(logger: Logger): RequestHandler {
  return pinoHttp({
    logger,
    genReqId: (req, res) => {
      const incoming = req.headers['x-request-id'];
      const id = typeof incoming === 'string' && UUID.test(incoming) ? incoming : randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
  });
}
