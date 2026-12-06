import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = readFileSync('scripts/create-releases.sh', 'utf8');
const workflow = readFileSync('.github/workflows/release-packages.yml', 'utf8');

test('the tag points at the commit that last set the package version', () => {
  assert.ok(script.includes('git log -1 --format=%H -- "$manifest"'));
  assert.ok(script.includes('gh release create "$tag" "$file" --target "$target"'));
});

test('private packages and releases that already exist are skipped', () => {
  assert.ok(script.includes('Private package, skipped'));
  assert.ok(script.includes('gh release view "$tag"'));
});

test('the workflow only asks for write access to contents', () => {
  assert.ok(workflow.includes('permissions:\n  contents: write'));
  assert.ok(!workflow.includes('pull_request'));
});
