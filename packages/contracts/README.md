# @barpraza/contracts

One source of truth for every HTTP route and event of Bar Praza.

- `openapi/<service>.yaml`: one OpenAPI 3.1 file for each of the 21 services. Every operation has `x-access`: `pub`, `auth`, `admin:<permission>`, `hook` or `sys`. Operations marked `x-skeleton: true` have the route and the access but not the full body yet.
- `asyncapi.yaml`: AsyncAPI 3 for the exchange `bp.events`. The routing key is the event name and every message is the envelope `{ id, type, occurred_at, producer, venue_id, data }`.
- `src/generated`: TypeScript types per service (openapi-typescript) and a zod schema per event. Run `pnpm generate` after changing a YAML file and commit the result.

The event list comes from the blueprint events table. There is no `events.py` in any repo.

## Use

```ts
import type { paths } from '@barpraza/contracts/identity';
import { eventSchemas } from '@barpraza/contracts';

const event = eventSchemas['venue.status'].parse(message);
```

The YAML files are also exported: `@barpraza/contracts/openapi/identity.yaml` and `@barpraza/contracts/asyncapi.yaml`.

## Commands

Run them in Docker, as in the bp-shared README.

| Command | What it does |
| --- | --- |
| `pnpm test` | Checks every blueprint route is in exactly one OpenAPI file, every event has a message, the generated files exist and the lint works. |
| `pnpm lint` | Spectral on all specs. Fails on any error. CI runs it. |
| `pnpm breaking [ref]` | Compares `openapi/` with the same files at a git ref (default `origin/dev`) using oasdiff in Docker and lists breaking changes. |

## Versioning rule

A breaking change needs a major version. Breaking means: removing or renaming a route, removing or renaming a field, making a field required, changing a type, a status code or an access, or removing an event or one of its keys.

1. Change the YAML and run `pnpm generate`.
2. Run `pnpm breaking`. If it lists a breaking change, raise the major number of `info.version` in that file and of the package (`pnpm changeset`, pick `major`). The check fails until you do.
3. Adding a route, an optional field or an event is minor. Fixing text is patch.
4. Land the contract first, then the producing service, then the consumers.
