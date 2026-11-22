#!/usr/bin/env bash
set -euo pipefail

REGISTRY="${REGISTRY:-http://127.0.0.1:4873}"
: "${NPM_TOKEN:?NPM_TOKEN is required (see make secrets in bp-platform)}"

VERSION="0.0.0-smoke.$(date +%s)"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

AUTH_LINE="//${REGISTRY#http://}/:_authToken=${NPM_TOKEN}"

mkdir "$WORK_DIR/publish" "$WORK_DIR/consume"

cat > "$WORK_DIR/publish/package.json" <<JSON
{ "name": "@barpraza/hello", "version": "$VERSION", "main": "index.js" }
JSON
echo "module.exports = () => 'hello';" > "$WORK_DIR/publish/index.js"
printf '@barpraza:registry=%s\n%s\n' "$REGISTRY" "$AUTH_LINE" > "$WORK_DIR/publish/.npmrc"
(cd "$WORK_DIR/publish" && npm publish --tag smoke)

echo '{ "name": "scratch", "version": "1.0.0" }' > "$WORK_DIR/consume/package.json"
printf '@barpraza:registry=%s\n%s\n' "$REGISTRY" "$AUTH_LINE" > "$WORK_DIR/consume/.npmrc"
(cd "$WORK_DIR/consume" && npm install "@barpraza/hello@$VERSION")

RESULT="$(cd "$WORK_DIR/consume" && node -e "console.log(require('@barpraza/hello')())")"
[ "$RESULT" = "hello" ] || { echo "Smoke failed: got '$RESULT'"; exit 1; }
echo "Registry smoke OK: @barpraza/hello@$VERSION"
