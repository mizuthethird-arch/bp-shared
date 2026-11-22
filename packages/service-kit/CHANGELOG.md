# @barpraza/service-kit

## 0.3.0

### Minor Changes

- 0cf32c6: loadConfig reads any variable from the file named by `<VAR>_FILE`, so Docker secrets in /run/secrets work.

## 0.2.0

### Minor Changes

- dd723ea: Add auth guards: createAuth with requireStaff, requireCustomer, requireService, verifyInternalHeader and getServiceToken, plus the JWKS verifier and the Valkey permission cache.

## 0.1.0

### Minor Changes

- First release: createService, loadConfig, error model, pino logging, migrate runner and shutdown.
