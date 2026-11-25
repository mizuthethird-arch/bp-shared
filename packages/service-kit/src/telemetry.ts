import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { MySQL2Instrumentation } from '@opentelemetry/instrumentation-mysql2';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { BatchSpanProcessor, type SpanProcessor } from '@opentelemetry/sdk-trace-base';

export interface TelemetryOptions {
  /** Shown as service.name in Tempo, Loki and Grafana. */
  serviceName: string;
  /** Replaces the OTLP trace exporter. Used by tests. */
  spanProcessors?: SpanProcessor[];
}

export interface Telemetry {
  enabled: boolean;
  shutdown(): Promise<void>;
}

/**
 * Starts OpenTelemetry for the service: traces, metrics and logs go to the OTLP endpoint named by
 * OTEL_EXPORTER_OTLP_ENDPOINT (http://lgtm:4318 in the platform), with HTTP, Express and mysql2 instrumented.
 * Does nothing when the endpoint is not set. Call it before the service imports express and mysql2.
 */
export function startTelemetry(options: TelemetryOptions): Telemetry {
  if (!process.env['OTEL_EXPORTER_OTLP_ENDPOINT']) return { enabled: false, shutdown: async () => undefined };
  process.env['OTEL_SEMCONV_STABILITY_OPT_IN'] ??= 'http';
  const sdk = new NodeSDK({
    serviceName: options.serviceName,
    spanProcessors: options.spanProcessors ?? [new BatchSpanProcessor(new OTLPTraceExporter())],
    metricReaders: [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter() })],
    logRecordProcessors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })],
    instrumentations: [new HttpInstrumentation(), new ExpressInstrumentation(), new MySQL2Instrumentation()],
  });
  sdk.start();
  return { enabled: true, shutdown: () => sdk.shutdown() };
}
