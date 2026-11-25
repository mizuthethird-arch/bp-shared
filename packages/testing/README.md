# @barpraza/testing

Test helpers shared by every Bar Praza service. Tests use real MySQL 8.4 and RabbitMQ 4 in containers.

## Run the tests (Docker only)

Mount the Docker socket so Testcontainers can start siblings:

```bash
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD:/app" -w /app \
  -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -e TESTCONTAINERS_RYUK_DISABLED=true \
  node:22-alpine sh -c "npm i -g pnpm@10.18.0 && pnpm install --frozen-lockfile && pnpm --filter @barpraza/testing coverage"
```

## Helpers

| Helper | What it does |
| --- | --- |
| `startMysql()` | MySQL 8.4. `createDatabase({ migrationsDir })` gives a new database per call with the migrations run; `drop()` removes it. |
| `startRabbit()` | RabbitMQ 4 with the topic exchange `bp.events`. `createQueue(key)` binds a test queue, `publish(key, body)` sends, `queue.next()` reads. |
| `expectMatchesOpenApi(res, service, operationId)` | Fails unless the status is declared and the body fits the schema in `@barpraza/contracts`. |
| `expectEventMatches(message, name)` | Fails unless the event fits its zod schema in `@barpraza/contracts`. |
| `startTestJwks()` | A local `/jwks` server with `signStaffToken({ role, perms })` and `signCustomerToken()`. |
| `BAR_PRAZA_VENUE_ID`, `ROLE_IDS` | The seeded venue and the owner, floor and kitchen role ids. |
| `migrationRoundTrip(dir)` | On a fresh MySQL: up, dump SHOW CREATE TABLE, down to nothing, up again and compare. Fails if a down script leaves a table behind or the schema differs. Use it in every service: `await migrationRoundTrip("migrations")`. |
| `checkSuites(report, expectedFiles)` | The suite gate: fails if a test file did not run or a test was skipped, todo or failed. |

## One container for the whole run

Add the global setup to `vitest.config.ts` and every test file reuses the same containers:

```ts
test: { globalSetup: ['@barpraza/testing/global-setup'] }
```

Without it, each file starts its own containers.

## Contract-test rule

A consumer pins a provider's `@barpraza/contracts` version. Before a provider merges a breaking change to its OpenAPI file, CI runs `openapi-diff` (`pnpm --filter @barpraza/contracts breaking`) and the change needs a major bump of the contracts package. Every route test calls `expectMatchesOpenApi` and every published event calls `expectEventMatches`.

## Sample

`test/sample-route.test.ts` shows a route on a real MySQL checked against its contract. `bp-service-template` does not exist yet; when it does, copy this sample there.
