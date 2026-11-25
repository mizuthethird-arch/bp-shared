#!/bin/sh
# Attaches the tarball of each package version, as the registry holds it, to its bp-shared GitHub release.
# CI publishes these exact files into its own Verdaccio, because a rebuild is not byte-identical.
# Needs NPM_REGISTRY, gh signed in, and the tags pushed (pnpm release:tarballs pushes them).
set -eu

work="$(mktemp -d)"

for manifest in packages/*/package.json; do
  name="$(node -p "require('./$manifest').name")"
  version="$(node -p "require('./$manifest').version")"
  short="${name#@barpraza/}"
  tag="$name@$version"
  if ! git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
    echo "Not released: $tag"
    continue
  fi
  if gh release view "$tag" >/dev/null 2>&1; then
    echo "Release exists: $tag"
    continue
  fi
  file="$work/barpraza-$short-$version.tgz"
  curl -fsS -o "$file" "$NPM_REGISTRY/$name/-/$short-$version.tgz"
  gh release create "$tag" "$file" --verify-tag --title "$tag" --notes "Exact tarball published to Verdaccio."
done
