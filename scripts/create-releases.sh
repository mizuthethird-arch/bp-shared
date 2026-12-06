#!/bin/sh
# Creates a GitHub release, and its tag, for each public package version that has none yet.
# The tag points at the last commit that changed the package's package.json, where its version was set.
set -eu

work="$(mktemp -d)"

for manifest in packages/*/package.json; do
  dir="$(dirname "$manifest")"
  name="$(node -p "require('./$manifest').name")"
  version="$(node -p "require('./$manifest').version")"
  private="$(node -p "Boolean(require('./$manifest').private)")"
  tag="$name@$version"

  if [ "$private" = "true" ]; then
    echo "Private package, skipped: $tag"
    continue
  fi
  if gh release view "$tag" >/dev/null 2>&1; then
    echo "Release exists: $tag"
    continue
  fi

  target="$(git log -1 --format=%H -- "$manifest")"
  out="$work/$(basename "$dir")"
  mkdir -p "$out"
  (cd "$dir" && pnpm pack --pack-destination "$out" >/dev/null)
  file="$(ls "$out"/*.tgz)"

  echo "Releasing $tag at $target"
  gh release create "$tag" "$file" --target "$target" --title "$tag" \
    --notes "Tarball packed from the tagged commit."
done
