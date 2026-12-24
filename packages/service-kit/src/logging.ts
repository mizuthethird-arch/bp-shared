import { randomUUID } from 'node:crypto';
import type { Writable } from 'node:stream';
import { logs, trace } from '@opentelemetry/api';
import type { RequestHandler } from 'express';
import { pino, type LevelWithSilent, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { scrub } from './redact.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The trace_id and span_id of the active span, so a log line in Loki links to its trace in Tempo. */
function traceIds(): { trace_id?: string; span_id?: string } {
  const span = trace.getActiveSpan();
  if (!span) return {};
  const { traceId, spanId } = span.spanContext();
  return { trace_id: traceId, span_id: spanId };
}

/** Sends a log line to OpenTelemetry, which does nothing until telemetry is started. Pino levels 10 to 60 map to severities 1 to 21. */
function sendToOpenTelemetry(line: Record<string, unknown>): void {
  const { level, msg, time: _time, ...fields } = line as Record<string, unknown> & { level: number; msg?: string };
  logs.getLogger('@barpraza/service-kit').emit({
    severityNumber: (level * 4) / 10 - 3,
    severityText: String(pino.levels.labels[level]),
    body: msg ?? '',
    attributes: fields as Record<string, never>,
  });
}

/**
 * A pino logger that takes the secrets out of every finished line (see scrub), adds trace_id and span_id,
 * and also sends every line to OpenTelemetry. Writes to stdout unless given a destination.
 */
export function createLogger(level: LevelWithSilent, destination: Writable = process.stdout): Logger {
  return pino(
    { level, timestamp: pino.stdTimeFunctions.isoTime, mixin: traceIds },
    {
      write(text: string) {
        const line = scrub(JSON.parse(text)) as Record<string, unknown>;
        destination.write(`${JSON.stringify(line)}\n`);
        sendToOpenTelemetry(line);
      },
    },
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
