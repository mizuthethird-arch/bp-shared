import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { logs, trace } from '@opentelemetry/api';
import type { RequestHandler } from 'express';
import { pino, type LevelWithSilent, type Logger } from 'pino';
import { pinoHttp, stdSerializers } from 'pino-http';
import { REDACTED_KEYS } from './redact.js';

const redactPaths = [
  ...REDACTED_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

const SHARE_TOKEN = /(\/share(?:-links)?\/)[^/?#]+/;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The trace_id and span_id of the active span, so a log line in Loki links to its trace in Tempo. */
function traceIds(): { trace_id?: string; span_id?: string } {
  const span = trace.getActiveSpan();
  if (!span) return {};
  const { traceId, spanId } = span.spanContext();
  return { trace_id: traceId, span_id: spanId };
}

/**
 * Sends each finished pino line to the OpenTelemetry logger, which does nothing until telemetry is started.
 * Pino levels 10 to 60 map to OpenTelemetry severities 1, 5, 9, 13, 17 and 21.
 */
function openTelemetryStream(): Writable {
  return new Writable({
    write(chunk: Buffer, _encoding, done) {
      const { level, msg, time: _time, ...fields } = JSON.parse(chunk.toString()) as Record<string, unknown> & {
        level: number;
        msg?: string;
      };
      logs.getLogger('@barpraza/service-kit').emit({
        severityNumber: (level * 4) / 10 - 3,
        severityText: String(pino.levels.labels[level]),
        body: msg ?? '',
        attributes: fields as Record<string, never>,
      });
      done();
    },
  });
}

/**
 * A pino logger that replaces secrets (password, pin, token, code, cookie, authorization) with [REDACTED],
 * adds trace_id and span_id, and also sends every line to OpenTelemetry. Writes to stdout unless given a destination.
 */
export function createLogger(level: LevelWithSilent, destination: Writable = process.stdout): Logger {
  return pino(
    {
      level,
      redact: { paths: redactPaths, censor: '[REDACTED]' },
      timestamp: pino.stdTimeFunctions.isoTime,
      mixin: traceIds,
    },
    pino.multistream([
      { level: 'trace', stream: destination },
      { level: 'trace', stream: openTelemetryStream() },
    ]),
  );
}

/** Request logging middleware. Hides the token of /share/<token> and /share-links/<token> URLs. Keeps an incoming X-Request-Id when it is a UUID, otherwise creates one, and echoes it back. */
export function httpLogger(logger: Logger): RequestHandler {
  return pinoHttp({
    logger,
    serializers: {
      req: (req: Parameters<typeof stdSerializers.req>[0]) => {
        const serialized = stdSerializers.req(req);
        return { ...serialized, url: serialized.url.replace(SHARE_TOKEN, '$1[REDACTED]') };
      },
    },
    genReqId: (req, res) => {
      const incoming = req.headers['x-request-id'];
      const id = typeof incoming === 'string' && UUID.test(incoming) ? incoming : randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
  });
}
