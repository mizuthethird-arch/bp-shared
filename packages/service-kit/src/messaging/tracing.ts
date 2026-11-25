import { context, propagation, ROOT_CONTEXT, trace, type Context, type Tracer } from '@opentelemetry/api';

/** The service-kit tracer. Fetched on each use so it follows whichever tracer provider is registered. */
export const tracer = {
  startSpan: (...args: Parameters<Tracer['startSpan']>) => trace.getTracer('@barpraza/service-kit').startSpan(...args),
};

/** The W3C traceparent of the active span, or undefined when no span is active. */
export function currentTraceparent(): string | undefined {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  return carrier['traceparent'];
}

/** The context that a traceparent value, or a header object holding one, points to. */
export function contextFrom(carrier: object | undefined): Context {
  return propagation.extract(ROOT_CONTEXT, carrier ?? {});
}

/** The headers that make `ctx` the parent of whatever reads the message. */
export function headersFor(ctx: Context): Record<string, string> {
  const headers: Record<string, string> = {};
  propagation.inject(ctx, headers);
  return headers;
}
