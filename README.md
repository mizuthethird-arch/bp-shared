# bp-shared

Shared npm packages for Bar Praza, versioned with changesets:

- `@barpraza/service-kit`
- `@barpraza/contracts`
- `@barpraza/testing`
- `@barpraza/hello` (test package to check the registry)

Everything runs in Docker. Part 1 uses Verdaccio from `bp-platform` as the registry.

## Start the registry

In `bp-platform`:

```bash
bash scripts/secrets.sh   # same as `make secrets`: creates the publish user and saves NPM_TOKEN in .env
```

Verdaccio runs at http://127.0.0.1:4873 (http://verdaccio:4873 inside Docker). `.env` is never committed.

## Bump a package

1. Run `pnpm changeset`, pick the packages and the bump (patch, minor, major) and write a short note.
2. Commit the file created in `.changeset/` with your change.
3. When releasing, run `pnpm changeset version` and commit the version and CHANGELOG updates.

## Publish

Run it in a container on the compose network, with the token from `bp-platform/.env`:

```bash
set -a; . ../bp-platform/.env; set +a
docker run --rm --network bp-platform_default \
  -e NPM_TOKEN -e NPM_REGISTRY=http://verdaccio:4873 -e NPM_REGISTRY_HOST=verdaccio:4873 \
  -v "$PWD:/app" -w /app node:22-alpine \
  sh -c "apk add -q git && git config --global --add safe.directory /app && npm i -g pnpm@10.18.0 && pnpm install --frozen-lockfile && pnpm release"
```

Then, on your PC, attach the published tarballs to the GitHub releases. Service CI publishes these exact files into its own Verdaccio, because a rebuild is not byte-identical:

```bash
NPM_REGISTRY=http://127.0.0.1:4873 pnpm release:tarballs
```

Only the `publisher` user can publish `@barpraza/*`. Everything else is proxied from npmjs.

## Consume

Add this `.npmrc` to the repo, then install with a pinned version:

```
@barpraza:registry=http://verdaccio:4873
```

```bash
npm install @barpraza/service-kit@1.2.3 --save-exact
```

Outside Docker use `http://127.0.0.1:4873` instead.

## Check the registry

```bash
NPM_TOKEN=... bash scripts/registry-smoke.sh
```

It publishes a throwaway prerelease of `@barpraza/hello` and installs it in a temp dir.

## Later: GitHub Packages

In P19 the same packages move to GitHub Packages. Only the registry URL in `.npmrc` and the token change; the package names and versions stay the same.
