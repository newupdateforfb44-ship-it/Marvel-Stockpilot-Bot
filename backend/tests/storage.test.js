// tests/storage.test.js — path safety in the real storage layer
process.env.TELEGRAM_BOT_TOKEN = 'x';
process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
process.env.UPSTASH_REDIS_REST_TOKEN = 'x';
const os = require('os');
const path = require('path');
process.env.STORAGE_ROOT = path.join(os.tmpdir(), 'sp-test-storage');

const fakeRedis = require('./helpers/fakeRedis');
fakeRedis.install();

const { test } = require('node:test');
const assert = require('node:assert');
const storage = require('../services/storageService');

test('normal path resolves inside project', () => {
  const p = storage.safeJoin('proj1', 'src/index.js');
  assert.ok(p.includes('proj1'));
  assert.ok(p.endsWith(path.join('src', 'index.js')));
});

test('traversal and absolute paths are blocked', () => {
  assert.throws(() => storage.safeJoin('proj1', '../other/file'));
  assert.throws(() => storage.safeJoin('proj1', '../../etc/passwd'));
  assert.throws(() => storage.safeJoin('proj1', '/etc/passwd'));
});

test('deleting the project root is refused', async () => {
  await storage.ensureProjectDir('proj-del');
  await assert.rejects(() => storage.deletePath('proj-del', ''));
  await assert.rejects(() => storage.deletePath('proj-del', '.'));
});
