#!/bin/sh
# Runs a pnpm command in Docker on the bp-platform network (Verdaccio) with the Docker socket for Testcontainers.
# Usage: scripts/docker-test.sh packages/service-kit "pnpm coverage"
docker run --rm --network bp-platform_default \
  -v bp-pnpm-store:/tmp/pnpm-store -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD:/app" -w "/app/$1" \
  -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -e TESTCONTAINERS_RYUK_DISABLED=true -e NPM_REGISTRY=http://verdaccio:4873 -e NPM_REGISTRY_HOST=verdaccio:4873 \
  node:22-alpine sh -c "npm i -g pnpm@10.18.0 >/dev/null && cd /app && pnpm install --store-dir /tmp/pnpm-store && pnpm --filter @barpraza/contracts build && cd /app/$1 && $2"
