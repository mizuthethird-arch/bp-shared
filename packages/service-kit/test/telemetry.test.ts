import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { afterEach, describe, expect, it } from 'vitest';
import { startTelemetry } from '../src/telemetry.js';

afterEach(() => {
  delete process.env['OTEL_EXPORTER_OTLP_ENDPOINT'];
});

describe('startTelemetry', () => {
  it('does nothing when OTEL_EXPORTER_OTLP_ENDPOINT is not set', async () => {
    const telemetry = startTelemetry({ serviceName: 'venue' });
    expect(telemetry.enabled).toBe(false);
    await expect(telemetry.shutdown()).resolves.toBeUndefined();
  });

  it('starts the SDK with the service name and stops it', async () => {
    process.env['OTEL_EXPORTER_OTLP_ENDPOINT'] = 'http://127.0.0.1:1';
    const exporter = new InMemorySpanExporter();
    const telemetry = startTelemetry({ serviceName: 'venue', spanProcessors: [new SimpleSpanProcessor(exporter)] });
    expect(telemetry.enabled).toBe(true);
    await telemetry.shutdown();
  });
});
