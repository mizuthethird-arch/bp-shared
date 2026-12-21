export { createService, rawBodyOf, type ServiceOptions } from './create-service.js';
export { loadConfig, type EnvSource } from './config.js';
export {
  AppError,
  ERROR_CODES,
  errorHandler,
  notFoundHandler,
  toErrorResponse,
  type ErrorBody,
  type ErrorCode,
} from './errors.js';
export { createLogger, httpLogger } from './logging.js';
export { REDACTED_KEYS, redact } from './redact.js';
export { createAudit, type Audit, type AuditEntry } from './audit.js';
export { createPool, pingDb, withTransaction, type DbPool, type DbSettings } from './db.js';
export {
  MigrationChangedError,
  MissingDownError,
  migrateDown,
  migrateStatus,
  runMigrations,
  type MigrationStatus,
} from './migrate.js';
export { createShutdown, listenForShutdown, type ShutdownOptions } from './shutdown.js';

export * from './auth/index.js';

export { createBroker, type Broker, type BrokerOptions } from './messaging/broker.js';
export { createOutbox, type Outbox, type OutboxSettings } from './messaging/outbox.js';
export { createRelay, type Relay, type RelaySettings } from './messaging/relay.js';
export { consume, type Consumer, type ConsumerSettings, type EventEnvelope } from './messaging/consumer.js';
export { pingBroker } from './messaging/ping.js';
export {
  byBodyField,
  byIp,
  createMemoryStore,
  createValkeyStore,
  hashKey,
  rateLimit,
  type RateLimitHit,
  type RateLimitRule,
  type RateLimitStore,
} from './http/rate-limit.js';
export { idempotent, type IdempotentHandler, type IdempotentResult } from './http/idempotency.js';
export { startTelemetry, type Telemetry, type TelemetryOptions } from './telemetry.js';
export { runCheck } from './migrate-check.js';
