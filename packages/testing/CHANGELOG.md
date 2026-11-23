# @barpraza/testing

## 0.2.1

### Patch Changes

- Updated dependencies [c677632]
- Updated dependencies
  - @barpraza/contracts@0.3.0
  - @barpraza/service-kit@0.8.0

## 0.2.0

### Minor Changes

- Add `bp-migrate check`, which fails when a migration has no down script, and `migrationRoundTrip(dir)` in `@barpraza/testing`, which runs up, down to nothing and up again and compares the SHOW CREATE TABLE dumps.

### Patch Changes

- Updated dependencies
  - @barpraza/service-kit@0.6.0

## 0.1.3

### Patch Changes

- Updated dependencies [aef59bd]
  - @barpraza/service-kit@0.4.1

## 0.1.2

### Patch Changes

- Updated dependencies [5cfb7b4]
  - @barpraza/service-kit@0.4.0

## 0.1.1

### Patch Changes

- Updated dependencies [0cf32c6]
  - @barpraza/service-kit@0.3.0

## 0.1.0

### Minor Changes

- de7971e: First release: startMysql, startRabbit, checkSuites, expectMatchesOpenApi, expectEventMatches, startTestJwks token fixtures and seeded Bar Praza ids.
