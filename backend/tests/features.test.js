// tests/features.test.js — templates, settings sanitising, monitor throttle, backups
process.env.TELEGRAM_BOT_TOKEN = 'x';
process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
process.env.UPSTASH_REDIS_REST_TOKEN = 'x';
const os = require('os');
const path = require('path');
process.env.STORAGE_ROOT = path.join(os.tmpdir(), 'sp-test-features-' + process.pid);

const fakeRedis = require('./helpers/fakeRedis');
fakeRedis.install();

const { test } = require('node:test');
const assert = require('node:assert');
const templates = require('../services/templates');
const projectSvc = require('../services/projectService');
const monitor = require('../services/monitorService');
const storage = require('../services/storageService');

test('echo template ships runnable files', () => {
  const t = templates.get('echo-node');
  assert.ok(t.files['index.js'].includes('BOT_TOKEN'));
  assert.doesNotThrow(() => JSON.parse(t.files['package.json']));
  assert.strictEqual(templates.get('nope'), null);
});

test('cleanSettings whitelists and validates', () => {
  const c = projectSvc.cleanSettings({
    name: '  my bot \n',
    runtime: 'ruby',
    startCommand: 'node index.js\nrm -rf /',
    autoRestart: 0,
    scheduledRestartHours: 6,
    ownerId: 999, // must be ignored
  });
  assert.strictEqual(c.name, 'my bot');
  assert.strictEqual(c.runtime, undefined);
  assert.ok(!c.startCommand.includes('\n'));
  assert.strictEqual(c.autoRestart, false);
  assert.strictEqual(c.scheduledRestartHours, 6);
  assert.strictEqual(c.ownerId, undefined);
  assert.throws(() => projectSvc.cleanSettings({ scheduledRestartHours: 7 }));
});

test('auto-restart gives up after 3 attempts in the window', () => {
  const id = 'proj-throttle';
  assert.ok(monitor.allowAttempt(id));
  assert.ok(monitor.allowAttempt(id));
  assert.ok(monitor.allowAttempt(id));
  assert.strictEqual(monitor.allowAttempt(id), false);
});

test('backup create/list/restore/delete round-trip (needs adm-zip)', async (t) => {
  let AdmZip;
  try { AdmZip = require('adm-zip'); } catch { return t.skip('adm-zip not installed'); }
  const backups = require('../services/backupService');
  const pid = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  await storage.ensureProjectDir(pid);
  await storage.writeFile(pid, 'src/app.js', 'v1');
  const b = await backups.create(pid, 5);
  await storage.writeFile(pid, 'src/app.js', 'v2');
  assert.strictEqual((await backups.list(pid)).length, 1);
  await backups.restore(pid, b.id);
  assert.strictEqual(await storage.readFile(pid, 'src/app.js'), 'v1'); // single top-level folder NOT stripped
  assert.strictEqual((await backups.list(pid)).length, 2); // + automatic safety snapshot
  await assert.rejects(() => backups.create(pid, 2)); // limit enforced
  await backups.remove(pid, b.id);
  await assert.rejects(() => backups.restore(pid, '../../x'));
});
