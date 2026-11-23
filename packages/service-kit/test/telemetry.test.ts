import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { afterEach, describe, expect, it } from 'vitest';
import { startTelemetry } from '../src/telemetry.js';

afterEach(() => {
  delete process.env['OTEL_EXPORTER_OTLP_ENDPOINT'];
  delete process.env['OTEL_SEMCONV_STABILITY_OPT_IN'];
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

  it('uses the OTLP trace exporter when no span processor is given', async () => {
    process.env['OTEL_EXPORTER_OTLP_ENDPOINT'] = 'http://127.0.0.1:1';
    const telemetry = startTelemetry({ serviceName: 'venue' });
    expect(telemetry.enabled).toBe(true);
    await telemetry.shutdown();
  });

  it('asks for the stable HTTP metric names unless the service chose otherwise', async () => {
    process.env['OTEL_EXPORTER_OTLP_ENDPOINT'] = 'http://127.0.0.1:1';
    await startTelemetry({ serviceName: 'venue' }).shutdown();
    expect(process.env['OTEL_SEMCONV_STABILITY_OPT_IN']).toBe('http');

    process.env['OTEL_SEMCONV_STABILITY_OPT_IN'] = 'http/dup';
    await startTelemetry({ serviceName: 'venue' }).shutdown();
    expect(process.env['OTEL_SEMCONV_STABILITY_OPT_IN']).toBe('http/dup');
  });
});
