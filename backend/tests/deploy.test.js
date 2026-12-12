// tests/deploy.test.js — GitHub URL parsing, deploy history, rollback, safe replace
process.env.TELEGRAM_BOT_TOKEN = 'x';
process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
process.env.UPSTASH_REDIS_REST_TOKEN = 'x';
const os = require('os');
const path = require('path');
process.env.STORAGE_ROOT = path.join(os.tmpdir(), 'sp-test-deploy-' + process.pid);

const fakeRedis = require('./helpers/fakeRedis');
fakeRedis.install();

const { test } = require('node:test');
const assert = require('node:assert');
const github = require('../services/githubImport');
const storage = require('../services/storageService');

test('parseRepo accepts URLs and owner/repo, rejects everything else', () => {
  assert.deepStrictEqual(github.parseRepo('https://github.com/acme/my-bot'), { owner: 'acme', repo: 'my-bot', ref: '' });
  assert.deepStrictEqual(github.parseRepo('acme/my-bot.git'), { owner: 'acme', repo: 'my-bot', ref: '' });
  assert.deepStrictEqual(github.parseRepo('https://github.com/acme/my-bot/tree/dev'), { owner: 'acme', repo: 'my-bot', ref: 'dev' });
  assert.deepStrictEqual(github.parseRepo('acme/my-bot', 'feature/x'), { owner: 'acme', repo: 'my-bot', ref: 'feature/x' });
  for (const bad of [
    'https://evil.com/acme/my-bot',
    'http://github.com/acme/my-bot',
    'https://github.com/acme',
    'https://github.com.evil.com/a/b',
    'file:///etc/passwd',
    '',
    'a/b/c/d',
  ]) {
    assert.throws(() => github.parseRepo(bad), undefined, bad);
  }
  assert.throws(() => github.parseRepo('acme/my-bot', '../../etc'));
  assert.throws(() => github.parseRepo('acme/my-bot', 'a b'));
});

test('deploy history: record, list, rollback, safe replace (needs a zip lib)', async (t) => {
  try { require('adm-zip'); } catch { return t.skip('adm-zip not installed'); }
  const deploy = require('../services/deployService');
  const zipSvc = require('../services/zipService');
  const pid = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  await storage.ensureProjectDir(pid);

  await storage.writeFile(pid, 'index.js', 'v1');
  const d1 = await deploy.record(pid, { source: 'zip', note: 'one' });
  await new Promise((r) => setTimeout(r, 5));
  await storage.writeFile(pid, 'index.js', 'v2');
  await storage.writeFile(pid, 'extra.txt', 'only in v2');
  await deploy.record(pid, { source: 'github', note: 'two' });

  let list = await deploy.list(pid);
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[0].source, 'github'); // newest first

  await deploy.rollback(pid, d1.id);
  assert.strictEqual(await storage.readFile(pid, 'index.js'), 'v1');
  await assert.rejects(() => storage.readFile(pid, 'extra.txt'), 'files from the newer deploy are gone');
  list = await deploy.list(pid);
  assert.strictEqual(list[0].source, 'rollback');
  assert.strictEqual(list.length, 3);

  await assert.rejects(() => deploy.rollback(pid, '../../x'));
  await assert.rejects(() => deploy.rollback(pid, '1234567890123'));

  // a corrupt zip must not wipe the project
  await assert.rejects(() => deploy.replaceFiles(pid, Buffer.from('not a zip'), { stripRoot: true }));
  assert.strictEqual(await storage.readFile(pid, 'index.js'), 'v1');

  await deploy.removeAll(pid);
  assert.deepStrictEqual(await deploy.list(pid), []);
});

test('history keeps only the most recent entries', async (t) => {
  try { require('adm-zip'); } catch { return t.skip('adm-zip not installed'); }
  const deploy = require('../services/deployService');
  const pid = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  await storage.ensureProjectDir(pid);
  await storage.writeFile(pid, 'a.txt', 'x');
  for (let i = 0; i < deploy.KEEP + 3; i++) {
    await deploy.record(pid, { source: 'zip', note: String(i) });
    await new Promise((r) => setTimeout(r, 3));
  }
  const list = await deploy.list(pid);
  assert.strictEqual(list.length, deploy.KEEP);
  assert.strictEqual(list[0].note, String(deploy.KEEP + 2));
  await deploy.removeAll(pid);
});
