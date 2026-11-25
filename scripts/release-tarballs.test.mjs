import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = readFileSync('scripts/release-tarballs.sh', 'utf8');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

test('release:tarballs pushes the tags, then attaches each published tarball to its release', () => {
  assert.equal(pkg.scripts['release:tarballs'], 'git push --tags && sh scripts/release-tarballs.sh');
});

test('the tarball comes from the registry, so CI gets the exact published bytes', () => {
  assert.ok(script.includes('curl -fsS -o "$file" "$NPM_REGISTRY/$name/-/$short-$version.tgz"'));
  assert.ok(script.includes('gh release create "$tag" "$file" --verify-tag'));
});

test('a release that already exists is skipped', () => {
  assert.ok(script.includes('gh release view "$tag"'));
});

test('a version with no tag was not released, so it is skipped', () => {
  assert.ok(script.includes('git rev-parse -q --verify "refs/tags/$tag"'));
});
