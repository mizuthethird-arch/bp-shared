import { Writable } from 'node:stream';
import { logs, SeverityNumber, trace } from '@opentelemetry/api';
import { InMemoryLogRecordExporter, LoggerProvider, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLogger } from '../src/logging.js';
import { startTestTracing, type TestTracing } from './helpers/tracing.js';

let exporter: InMemoryLogRecordExporter;
let provider: LoggerProvider;
let tracing: TestTracing;
const quiet = new Writable({ write: (_chunk, _encoding, done) => done() });

beforeEach(() => {
  tracing = startTestTracing();
  exporter = new InMemoryLogRecordExporter();
  provider = new LoggerProvider({ processors: [new SimpleLogRecordProcessor({ exporter })] });
  logs.setGlobalLoggerProvider(provider);
});

afterEach(async () => {
  logs.disable();
  await tracing.stop();
});

async function records() {
  await provider.forceFlush();
  return exporter.getFinishedLogRecords();
}

describe('log lines sent to OpenTelemetry', () => {
  it('emits each line with its message, severity and fields', async () => {
    createLogger('info', quiet).warn({ orderId: 'o-1' }, 'late order');
    const [record] = await records();
    expect(record?.body).toBe('late order');
    expect(record?.severityNumber).toBe(SeverityNumber.WARN);
    expect(record?.severityText).toBe('warn');
    expect(record?.attributes).toMatchObject({ orderId: 'o-1' });
  });

  it('uses an empty body for a line without a message', async () => {
    createLogger('info', quiet).info({ orderId: 'o-1' });
    expect((await records())[0]?.body).toBe('');
  });

  it.each([
    ['trace', 10, SeverityNumber.TRACE],
    ['debug', 20, SeverityNumber.DEBUG],
    ['info', 30, SeverityNumber.INFO],
    ['warn', 40, SeverityNumber.WARN],
    ['error', 50, SeverityNumber.ERROR],
    ['fatal', 60, SeverityNumber.FATAL],
  ] as const)('maps the %s level to its OpenTelemetry severity', async (level, _number, severity) => {
    createLogger('trace', quiet)[level]('x');
    expect((await records())[0]?.severityNumber).toBe(severity);
  });

  it('keeps the active trace on the record', async () => {
    const logger = createLogger('info', quiet);
    const traceId = trace.getTracer('test').startActiveSpan('work', (span) => {
      logger.info('inside');
      span.end();
      return span.spanContext().traceId;
    });
    expect((await records())[0]?.spanContext?.traceId).toBe(traceId);
  });

  it('still writes the line to the destination and keeps redacting secrets', async () => {
    const lines: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    createLogger('info', destination).info({ password: 'leak-me' }, 'hello');
    expect(lines).toHaveLength(1);
    expect(JSON.stringify((await records())[0]?.attributes)).not.toContain('leak-me');
  });
});
