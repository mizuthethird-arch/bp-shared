# @barpraza/service-kit

The Express 5 bootstrap every Bar Praza service imports instead of copying code. Node 22, ESM.

```bash
npm install @barpraza/service-kit@0.1.0 --save-exact
```

## Minimal service

```ts
import { createService, createPool, createLogger, listenForShutdown, loadConfig, pingDb } from '@barpraza/service-kit';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
const pool = createPool(config);

const app = createService({
  serviceName: config.SERVICE_NAME,
  logger,
  ping: () => pingDb(pool),
  routes: (app) => {
    app.get('/api/v1/example', (_req, res) => res.json({ ok: true }));
  },
});

const server = app.listen(config.PORT);
listenForShutdown({ server, pool, logger });
```

## API

### `createService(options)`

Returns an Express app with request logging, helmet, JSON body (100 kb), `/healthz`, `/readyz`, your routes, a 404 handler and the error handler.

| Option | Meaning |
| --- | --- |
| `serviceName` | Name of the service. |
| `ping` | `() => Promise<boolean>`. `/readyz` answers 503 `{status:'unavailable'}` when it returns false or throws. |
| `routes` | Optional `(app) => void` to register routes. |
| `logger` / `logLevel` | Your pino logger, or a level to create one (default `info`). |
| `pingBroker` | Optional `() => Promise<boolean>`, for example `() => pingBroker(broker)`. `/readyz` calls it only after `ping` succeeds, so a service with a broker is ready only when MySQL and RabbitMQ both answer. |

- `GET /healthz` and `GET /api/health-check` (alias for the legacy Docker HEALTHCHECK) → `200 {status:'ok'}`
- `GET /readyz` → `200 {status:'ok'}` or `503 {status:'unavailable'}`
- Unknown route → `404 {error:{code:'not_found',message:'Route not found'}}`

### Idempotency

`idempotent(pool, scope, handler)` wraps a POST route. The client sends `Idempotency-Key` (1 to 100 characters). The first call runs `handler(req, tx)` inside one transaction and stores its `{status, body}` in the service's `idempotency_keys` table (migration `0002_idempotency_keys.sql` of bp-service-template) with a 24 h expiry. The same key and body later returns the stored status and body without running the handler; two calls at the same time run it once. The same key with another body answers `422 idempotency_key_reused`. A missing key answers `400 bad_request`. If the handler throws, the change and the key roll back together.

```ts
app.post('/orders', idempotent(pool, 'orders.create', async (req, tx) => {
  const id = await createOrder(tx, req.body);
  return { status: 201, body: { id } };
}));
```

### `rateLimit(store, rules)`

Counts each request against every rule and answers `429 rate_limited` with `Retry-After` when one is over. Use `createValkeyStore(redis)` so every instance shares the counters, and `createMemoryStore()` in unit tests. Keys are SHA-256 hashes of the IP or the body field, so no address or email is stored. A rule whose key answers `undefined` is skipped.

```ts
const store = createValkeyStore(new Redis(config.VALKEY_URL));
app.post('/auth/magic-link', rateLimit(store, [
  { name: 'magic-link-ip', limit: 10, windowMs: 15 * 60_000, key: byIp },
  { name: 'magic-link-email', limit: 3, windowMs: 15 * 60_000, key: byBodyField('email') },
]), handler);
```

### `loadConfig(extra?, source = process.env)`

Validates the common variables with zod and returns them typed. Pass a zod shape as `extra` for the service's own variables. The error lists variable names only, never values. `TRUST_PROXY` is a hop count or a comma-separated list of addresses and CIDR ranges (default `1`); pass it to `createService({ trustProxy })` so `req.ip` is the client behind Caddy and the gateway.

Any variable can come from a file: set `<VAR>_FILE` (for example `DB_PASSWORD_FILE=/run/secrets/db_password`) and leave `<VAR>` unset. One trailing newline is removed. Setting both, or pointing at an unreadable file, is an error that names only the variable.

Common variables: `SERVICE_NAME`, `NODE_ENV`, `PORT` (3000), `LOG_LEVEL` (info), `DB_HOST`, `DB_PORT` (3306), `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_CONNECTION_LIMIT` (10), `RABBITMQ_URL`.

### Errors

`ERROR_CODES` is the single list of lowercase snake_case codes (`validation_error`, `not_found`, `forbidden`, `csrf`, `rate_limited`, `session_expired`, `internal` and more). `throw new AppError('not_found', 'No such order')` answers `{error:{code,message}}` with the status of that code. Any other error answers `500 internal` without details. Also exported: `errorHandler`, `notFoundHandler`, `toErrorResponse`.

### Logging

`createLogger(level, destination = stdout)` makes a pino logger that adds `trace_id` and `span_id` of the active span to every line, sends every line to OpenTelemetry (Loki in the platform) and replaces secrets with `[REDACTED]` at any depth: fields and headers with `password`, `pin`, `token`, `cookie`, `authorization`, `csrf`, `identity`, `signature` or `secret` in their name, `code`, `X-Api-Key`, the client address, and the tokens in URLs and messages (table QR, share links, data exports, query strings, `Bearer`). A new URL with a token in its path must be added to `SECRET_PATH` in `src/redact.ts`. `httpLogger(logger)` is the pino-http middleware: it keeps an incoming `X-Request-Id` that is a UUID, otherwise creates one, and returns it in the response header.

### Database

- `createPool(config)` creates the mysql2 pool from the `DB_*` settings.
- `pingDb(pool)` is true when `SELECT 1` works.
- `withTransaction(pool, work)` commits when `work` resolves, rolls back and rethrows when it rejects, and always releases the connection.

### Migrations

Files live in `migrations/NNNN_name.sql` with the matching `migrations/down/NNNN_name.down.sql`. The runner applies each file once in name order and records its SHA-256 in `schema_migrations`. It refuses to run when an applied file changed.

```bash
bp-migrate up
bp-migrate down 1
bp-migrate status
bp-migrate check   # no database needed: fails when a migration has no down script, or the reverse
```

`bp-migrate` reads its settings with `loadConfig()`, so all the common variables must be set (including `SERVICE_NAME` and `RABBITMQ_URL`), and the folder from `MIGRATIONS_DIR` (default `./migrations`). Exit codes: 0 done, 1 refused (changed file or missing down script), 2 bad arguments. From code: `runMigrations`, `migrateDown`, `migrateStatus`, `MigrationChangedError`, `MissingDownError`.

### Shutdown

`listenForShutdown({ server, consumers?, pool, logger })` handles SIGTERM and SIGINT: it stops the HTTP server, then each consumer (`{ stop(): Promise<void> }`), then the pool, and exits 0 (1 if a step failed). `createShutdown` returns the same function without registering signals.

### Auth guards

```ts
const auth = createAuth({
  jwksUrl: process.env.IDENTITY_JWKS_URL, issuer: 'https://identity...',
  gatewayKey: process.env.GATEWAY_INTERNAL_KEY,
  permissionCache: createPermissionCache(valkeyClient),      // ioredis client, optional
  identityUrl, clientId, clientSecret,                       // only to call other services
});
app.get('/orders', auth.requireStaff('orders.view'), handler);   // res.locals.staff
app.get('/me', auth.requireCustomer(), handler);                 // res.locals.customer
app.post('/reserve', auth.requireService('inventory.reserve'), handler); // res.locals.service
const token = await auth.getServiceToken('inventory.reserve');   // send as Bearer
```

- Tokens are ES256 JWTs checked against the JWKS (cached 10 min, one refetch on an unknown kid), issuer, audience (`staff`, `customer`, `service`) and expiry with `clockSkewSeconds` (default 30). Any failure is `401 session_expired`; a missing permission or scope is `403 forbidden`.
- Staff token: cookie `bp_staff`; customer: cookie `bp_customer`; service: `Authorization: Bearer`. Staff claims: `venue_id`, `role`, `permissions[]`. Service claim: `scope` (space separated).
- Revoked sessions: identity calls `createSessionDenylist(redis).add(ids)`; pass the same denylist to `createAuth({ denylist })` and their tokens get `401 session_expired` at once (key `revoked:sid:<id>`, kept 1 h). If Valkey cannot be read the request fails with 500: nothing is let through unchecked.
- The permission cache (Valkey, key `perm:<venue>:<role>`, 15 min) wins over the token claims. Call `cache.applyChange(event)` from the `permissions.changed` consumer; payload `{ venue_id, role, permissions? }` (without `permissions` the entry is removed).
- `verifyInternalHeader(header, requestId)` checks `X-BP-Identity` = `base64url(identity JSON).base64url(HMAC-SHA-256(payload + "\n" + requestId))` with `GATEWAY_INTERNAL_KEY`. The guards still verify the JWT and never trust this header alone (ADR-003).
- Assumed, not built yet: identity `POST /internal/oauth/token` (form-encoded client credentials, answers `access_token` and `expires_in`) and the `permissions.changed` payload above.

## Telemetry

Traces, metrics and logs go to Grafana LGTM over OTLP. Start the SDK before the service imports express and mysql2:

```bash
OTEL_EXPORTER_OTLP_ENDPOINT=http://lgtm:4318 SERVICE_NAME=venue   node --import @barpraza/service-kit/dist/instrument.js dist/main.js
```

`dist/instrument.js` registers the ESM loader hook and calls `startTelemetry({ serviceName })`, which instruments HTTP, Express and mysql2 and exports with OTLP over HTTP. Without `OTEL_EXPORTER_OTLP_ENDPOINT` it does nothing, so tests and plain `node` runs are unchanged.

- `enqueue` stores the `traceparent` of the active span beside the envelope in `outbox.payload`. The relay removes it before publishing, opens a `publish <type>` span in that trace and sends the context in the AMQP headers; the consumer runs the handler inside a `process <type>` span. A request, its event and the handler appear as one trace in Tempo.
- To find a request in Grafana, search the logs by `X-Request-Id` or `trace_id` (see `bp-platform/docs/observability.md`).

## Messaging

Needs the tables `outbox (id, type, payload, occurred_at, published_at, attempts)` and `inbox (message_id, received_at)`; the service template creates them. The topology is described in `bp-platform/docs/messaging.md`.

```ts
const broker = createBroker(config.RABBITMQ_URL);
const outbox = createOutbox({ producer: 'venue', venueId });

// in the same transaction as the state change
await withTransaction(pool, (tx) => outbox.enqueue(tx, 'venue.status', data));

createRelay({ pool, broker }).start(); // publishes outbox rows to bp.events

await consume({                        // quorum queue venue.events
  broker, pool, queue: 'venue.events', bindings: ['order.*'],
  handler: async (event, tx) => { /* runs in the inbox transaction */ },
});
```

- `enqueue` checks the whole envelope with the `@barpraza/contracts` zod schema, so `producer` must be the service that owns the event.
- The relay polls every 250 ms, publishes with publisher confirms and sets `published_at` after the confirm. Published rows are deleted after 7 days.
- A failed handler rolls back and retries through `<queue>.retry.1s`, `.10s`, `.60s` and `.5m`; after the 5th failure the message lands in `<queue>.dlq` with `x-attempt` and `x-error`.

## Run the tests

```bash
docker run --rm -v "$PWD:/app" -v /var/run/docker.sock:/var/run/docker.sock \
  -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -e TESTCONTAINERS_RYUK_DISABLED=true \
  -w /app/packages/service-kit node:22-alpine \
  sh -c "npm i -g pnpm@10.18.0 && pnpm coverage"
```

The Docker socket is for Testcontainers: the integration tests run the migrate runner, `withTransaction` and the messaging code against a real MySQL 8.4 and RabbitMQ 4. From the repo root, `sh scripts/docker-test.sh packages/service-kit "pnpm coverage"` does the same on the bp-platform network.

Coverage must stay at or above 98%.
