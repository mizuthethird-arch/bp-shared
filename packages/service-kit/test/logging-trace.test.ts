import { Writable } from 'node:stream';
import { trace } from '@opentelemetry/api';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLogger } from '../src/logging.js';
import { startTestTracing, type TestTracing } from './helpers/tracing.js';

let tracing: TestTracing;

beforeEach(() => {
  tracing = startTestTracing();
});

afterEach(async () => {
  await tracing.stop();
});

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

describe('trace ids in log lines', () => {
  it('adds trace_id and span_id of the active span', () => {
    const { lines, stream } = capture();
    const logger = createLogger('info', stream);
    trace.getTracer('test').startActiveSpan('work', (span) => {
      logger.info('inside');
      const { traceId, spanId } = span.spanContext();
      expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({ trace_id: traceId, span_id: spanId });
      span.end();
    });
  });

  it('adds nothing when no span is active', () => {
    const { lines, stream } = capture();
    createLogger('info', stream).info('outside');
    const line = JSON.parse(lines[0] ?? '{}');
    expect(line).not.toHaveProperty('trace_id');
    expect(line).not.toHaveProperty('span_id');
  });
});
