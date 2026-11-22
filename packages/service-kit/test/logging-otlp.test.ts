import { Writable } from 'node:stream';
import { logs, SeverityNumber } from '@opentelemetry/api-logs';
import { trace } from '@opentelemetry/api';
import { InMemoryLogRecordExporter, LoggerProvider, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLogger } from '../src/logging.js';
import { startTestTracing, type TestTracing } from './helpers/tracing.js';

let exporter: InMemoryLogRecordExporter;
let tracing: TestTracing;
const quiet = new Writable({ write: (_chunk, _encoding, done) => done() });

beforeEach(() => {
  tracing = startTestTracing();
  exporter = new InMemoryLogRecordExporter();
  logs.setGlobalLoggerProvider(new LoggerProvider({ processors: [new SimpleLogRecordProcessor(exporter)] }));
});

afterEach(async () => {
  logs.disable();
  await tracing.stop();
});

describe('log lines sent to OpenTelemetry', () => {
  it('emits each line with its message, severity and fields', () => {
    createLogger('info', quiet).warn({ orderId: 'o-1' }, 'late order');
    const [record] = exporter.getFinishedLogRecords();
    expect(record?.body).toBe('late order');
    expect(record?.severityNumber).toBe(SeverityNumber.WARN);
    expect(record?.severityText).toBe('warn');
    expect(record?.attributes).toMatchObject({ orderId: 'o-1' });
  });

  it.each([
    ['trace', 10, SeverityNumber.TRACE],
    ['debug', 20, SeverityNumber.DEBUG],
    ['info', 30, SeverityNumber.INFO],
    ['error', 50, SeverityNumber.ERROR],
    ['fatal', 60, SeverityNumber.FATAL],
  ] as const)('maps the %s level to its OpenTelemetry severity', (level, _number, severity) => {
    createLogger('trace', quiet)[level]('x');
    expect(exporter.getFinishedLogRecords()[0]?.severityNumber).toBe(severity);
  });

  it('keeps the active trace on the record', () => {
    const logger = createLogger('info', quiet);
    trace.getTracer('test').startActiveSpan('work', (span) => {
      logger.info('inside');
      span.end();
      expect(exporter.getFinishedLogRecords()[0]?.spanContext?.traceId).toBe(span.spanContext().traceId);
    });
  });

  it('still writes the line to the destination and keeps redacting secrets', () => {
    const lines: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    createLogger('info', destination).info({ password: 'leak-me' }, 'hello');
    expect(lines).toHaveLength(1);
    expect(JSON.stringify(exporter.getFinishedLogRecords()[0]?.attributes)).not.toContain('leak-me');
  });
});
