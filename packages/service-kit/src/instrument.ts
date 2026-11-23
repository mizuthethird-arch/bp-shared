import { register } from 'node:module';
import { startTelemetry } from './telemetry.js';

register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);

/** Entry for `node --import @barpraza/service-kit/dist/instrument.js`: starts telemetry before the service loads express. */
const telemetry = startTelemetry({ serviceName: process.env['SERVICE_NAME'] ?? 'unknown' });
process.once('SIGTERM', () => void telemetry.shutdown());
