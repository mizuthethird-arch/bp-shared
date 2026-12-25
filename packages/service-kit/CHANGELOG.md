# @barpraza/service-kit

## 0.12.8

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.84.0

## 0.12.7

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.83.0

## 0.12.6

### Patch Changes

- No log line holds a secret any more, at any depth: the identity, CSRF, tracking, PIN, API key, signature, cookie and authorization headers, the address of the client, and the tokens in URLs (table QR, share links, data exports, query strings) and in error messages. This holds for stdout and for OpenTelemetry.

## 0.12.5

### Patch Changes

- The outbox relay reads its batch with READ COMMITTED. Before, its gap locks made a write of the service wait, and the two could deadlock: MySQL stopped the write and the API answered 500.

## 0.12.4

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.82.0

## 0.12.3

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.81.0

## 0.12.2

### Patch Changes

- A message that can be neither acked nor retried (the channel closed or the database is gone) no longer ends in an unhandled rejection, which stops the process. The consumer reports it, opens a new channel and the broker delivers the message again.

## 0.12.1

### Patch Changes

- Stopping a consumer waits for the messages it is still handling. Before, the channel closed under them, and the failed acknowledgement ended the process with an unhandled error.

## 0.12.0

### Minor Changes

- T222: createService keeps the exact JSON bytes of each request; rawBodyOf(req) answers them so a webhook can check its signature.

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.61.0

## 0.11.49

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.60.0

## 0.11.48

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.59.0

## 0.11.47

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.58.0

## 0.11.46

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.57.0

## 0.11.45

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.56.0

## 0.11.44

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.55.0

## 0.11.43

### Patch Changes

- Updated dependencies [24143e3]
  - @barpraza/contracts@0.54.1

## 0.11.42

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.54.0

## 0.11.41

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.53.0

## 0.11.40

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.52.0

## 0.11.39

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.51.0

## 0.11.38

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.50.0

## 0.11.37

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.49.0

## 0.11.36

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.48.0

## 0.11.35

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.47.0

## 0.11.34

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.46.0

## 0.11.33

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.45.0

## 0.11.32

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.44.0

## 0.11.31

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.43.0

## 0.11.30

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.42.0

## 0.11.29

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.41.0

## 0.11.28

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.40.0

## 0.11.27

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.39.0

## 0.11.26

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.38.0

## 0.11.25

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.37.0

## 0.11.24

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.36.0

## 0.11.23

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.35.0

## 0.11.22

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.34.0

## 0.11.21

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.33.0

## 0.11.20

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.32.0

## 0.11.19

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.31.0

## 0.11.18

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.30.1

## 0.11.17

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.30.0

## 0.11.16

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.29.1

## 0.11.15

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.29.0

## 0.11.14

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.28.0

## 0.11.13

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.27.0

## 0.11.12

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.26.0

## 0.11.11

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.25.0

## 0.11.10

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.24.1

## 0.11.9

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.24.0

## 0.11.8

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.23.0

## 0.11.7

### Patch Changes

- Updated dependencies [dd5445f]
  - @barpraza/contracts@0.22.0

## 0.11.6

### Patch Changes

- Updated dependencies [69f3df5]
  - @barpraza/contracts@0.21.2

## 0.11.5

### Patch Changes

- Updated dependencies
- Updated dependencies [063686d]
  - @barpraza/contracts@0.21.1

## 0.11.4

### Patch Changes

- Updated dependencies [577177a]
  - @barpraza/contracts@0.21.0

## 0.11.3

### Patch Changes

- Updated dependencies [b59061c]
  - @barpraza/contracts@0.20.0

## 0.11.2

### Patch Changes

- Updated dependencies [741d71d]
- Updated dependencies [62aac40]
- Updated dependencies [9d2f2c0]
- Updated dependencies [e468475]
- Updated dependencies [62555b2]
- Updated dependencies [a07a098]
- Updated dependencies [95e1d0f]
- Updated dependencies [9abe1a6]
- Updated dependencies [085f166]
- Updated dependencies [c0add33]
  - @barpraza/contracts@0.19.0

## 0.11.1

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.8.0

## 0.11.0

### Minor Changes

- A shared denylist of revoked sessions: createSessionDenylist() and the denylist option of createAuth().

## 0.10.2

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.7.0

## 0.10.1

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.6.0

## 0.10.0

### Minor Changes

- rateLimit() with a Valkey store shared by every instance and a memory store, keyed by hashed IP or body field, answering 429 rate_limited with Retry-After, with failuresOnly rules for login and PIN. TRUST_PROXY in loadConfig and the trustProxy option of createService.

## 0.9.1

### Patch Changes

- Updated dependencies
  - @barpraza/contracts@0.5.0

## 0.9.0

### Minor Changes

- bfc2b44: ops.yaml specifies GET /feature-flags, POST and GET /ops/exports and the share-link routes. requireStaff() without a permission key lets any signed-in staff through. The test JWKS signs service tokens. The request log hides share-link tokens in the URL.

### Patch Changes

- Updated dependencies [bfc2b44]
  - @barpraza/contracts@0.4.0

## 0.8.0

### Minor Changes

- audit.entry can be produced by any service and carries actor_kind, actor_id, action, entity, entity_id, data, ip_hash and request_id. GET /audit-log is specified in ops.yaml. service-kit adds createAudit() and redact().

### Patch Changes

- Updated dependencies [c677632]
- Updated dependencies
  - @barpraza/contracts@0.3.0

## 0.7.0

### Minor Changes

- Add `idempotent(pool, scope, handler)` for POST routes (Idempotency-Key plus the same body runs the handler once and replays the stored response for 24 h; another body answers 422 `idempotency_key_reused`), `pingBroker(broker)`, the `pingBroker` option of `createService` so `/readyz` checks MySQL and RabbitMQ, and `/api/health-check` as an alias of `/healthz`.

## 0.6.0

### Minor Changes

- Add `bp-migrate check`, which fails when a migration has no down script, and `migrationRoundTrip(dir)` in `@barpraza/testing`, which runs up, down to nothing and up again and compares the SHOW CREATE TABLE dumps.

## 0.5.0

### Minor Changes

- Add OpenTelemetry: `startTelemetry` and `dist/instrument.js` (traces, metrics and logs over OTLP, HTTP, Express and mysql2 instrumented), `traceparent` carried through the outbox and RabbitMQ headers, `trace_id` and `span_id` on every log line, and every log line sent to OpenTelemetry. `createLogger` now writes to stdout by default.

## 0.4.1

### Patch Changes

- aef59bd: createBroker no longer declares the exchanges unless `declareExchanges: true` is passed, because a service user may not configure them; rabbitmq/definitions.json creates them.

## 0.4.0

### Minor Changes

- 5cfb7b4: Add messaging: createBroker, createOutbox (enqueue with the contracts schema), createRelay (publisher confirms, 7 day purge) and consume (quorum queue, inbox dedupe, retry queues and a DLQ after 5 tries).

## 0.3.0

### Minor Changes

- 0cf32c6: loadConfig reads any variable from the file named by `<VAR>_FILE`, so Docker secrets in /run/secrets work.

## 0.2.0

### Minor Changes

- dd723ea: Add auth guards: createAuth with requireStaff, requireCustomer, requireService, verifyInternalHeader and getServiceToken, plus the JWKS verifier and the Valkey permission cache.

## 0.1.0

### Minor Changes

- First release: createService, loadConfig, error model, pino logging, migrate runner and shutdown.
