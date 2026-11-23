# @barpraza/contracts

## 0.3.0

### Minor Changes

- audit.entry can be produced by any service and carries actor_kind, actor_id, action, entity, entity_id, data, ip_hash and request_id. GET /audit-log is specified in ops.yaml. service-kit adds createAudit() and redact().

### Patch Changes

- c677632: GET /staff/auth/me documents 403 no_panel_access for an account that no longer has panel access.

## 0.2.0

### Minor Changes

- Every OpenAPI file has the `Health` schema and the `IdempotencyKey` header parameter. ops.yaml describes `/healthz`, `/readyz` and `/api/health-check`.

## 0.1.0

### Minor Changes

- First release: OpenAPI for the 21 services, AsyncAPI for bp.events, generated TypeScript types, zod schemas per event, spectral lint and the breaking-change check.
