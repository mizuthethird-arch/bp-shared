#!/bin/sh
# Compares openapi/*.yaml with the same files at a git ref (default origin/dev) using oasdiff in Docker.
# Lists every breaking change and exits 1 when one has no major bump in info.version.
set -eu

base_ref="${1:-origin/dev}"
here="$(cd "$(dirname "$0")/.." && pwd)"
repo_root="$(git -C "$here" rev-parse --show-toplevel)"
prefix="$(git -C "$here" rev-parse --show-prefix)openapi"
base_dir="$(mktemp -d "$here/.base-XXXXXX")"
trap 'rm -rf "$base_dir"' EXIT

git -C "$repo_root" archive "$base_ref" "$prefix" | tar -x -C "$base_dir"
failed=0

for file in "$here"/openapi/*.yaml; do
  name="$(basename "$file")"
  [ -f "$base_dir/$prefix/$name" ] || continue
  echo "== $name"
  MSYS_NO_PATHCONV=1 docker run --rm \
    -v "$base_dir/$prefix:/base:ro" -v "$here/openapi:/new:ro" \
    tufin/oasdiff@sha256:e6afae33552b0c2cbd1d00883cdbf03b8b9b05ebb4d2f8d8cb8392ddb48837d5 \
    breaking "/base/$name" "/new/$name" --fail-on MISSING-VERSION-BUMP || failed=1
done

exit "$failed"
