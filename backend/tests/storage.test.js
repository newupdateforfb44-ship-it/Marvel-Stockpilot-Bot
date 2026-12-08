// tests/storage.test.js — path traversal in storage layer
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');

// replicate safeJoin
function safeJoin(projectId, relPath) {
  const base = path.resolve('/tmp/storage/projects', projectId);
  const target = path.resolve(base, relPath || '.');
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw new Error('Path traversal blocked');
  }
  return target;
}

test('normal path resolves inside project', () => {
  const p = safeJoin('proj1', 'src/index.js');
  assert.ok(p.includes('proj1'));
  assert.ok(p.endsWith('src/index.js'));
});

test('traversal is blocked', () => {
  assert.throws(() => safeJoin('proj1', '../other/file'));
  assert.throws(() => safeJoin('proj1', '../../etc/passwd'));
});

test('absolute path is blocked', () => {
  assert.throws(() => safeJoin('proj1', '/etc/passwd'));
});
