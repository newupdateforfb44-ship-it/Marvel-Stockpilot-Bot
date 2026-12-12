// tests/safehttp.test.js — outbound requests must refuse internal targets
process.env.TELEGRAM_BOT_TOKEN = 'x';
const { test } = require('node:test');
const assert = require('node:assert');
const { safeRequest } = require('../services/safeHttp');
const { resolveSafe } = require('../services/ssrfGuard');

test('loopback / private / metadata targets are refused', async () => {
  for (const u of [
    'http://127.0.0.1:3000/',
    'http://localhost/',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.5/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
  ]) {
    await assert.rejects(() => safeRequest(u), undefined, u);
  }
});

test('non-http schemes and credentials are refused', async () => {
  await assert.rejects(() => resolveSafe('file:///etc/passwd'));
  await assert.rejects(() => resolveSafe('ftp://example.com/'));
  await assert.rejects(() => resolveSafe('http://user:pw@8.8.8.8/'));
});

test('public IP literal resolves to itself (no DNS needed)', async () => {
  const r = await resolveSafe('http://8.8.8.8/x');
  assert.strictEqual(r.address, '8.8.8.8');
  assert.strictEqual(r.family, 4);
});
