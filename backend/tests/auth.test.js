// tests/auth.test.js — initData validation against the real middleware
process.env.TELEGRAM_BOT_TOKEN = 'test_token_123';
process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
process.env.UPSTASH_REDIS_REST_TOKEN = 'x';

const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { validateInitData } = require('../middleware/auth');

const BOT_TOKEN = 'test_token_123';

function sign(params, botToken = BOT_TOKEN) {
  const dcs = Object.entries(params).map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
  return new URLSearchParams({ ...params, hash }).toString();
}

const now = () => Math.floor(Date.now() / 1000).toString();

test('valid initData is accepted', () => {
  const out = validateInitData(
    sign({ auth_date: now(), user: JSON.stringify({ id: 12345, first_name: 'A' }) })
  );
  assert.strictEqual(out.user.id, 12345);
});

test('tampered initData is rejected', () => {
  const qs = new URLSearchParams(
    sign({ auth_date: now(), user: JSON.stringify({ id: 12345 }) })
  );
  qs.set('user', JSON.stringify({ id: 99999 }));
  assert.strictEqual(validateInitData(qs.toString()), null);
});

test('wrong bot token is rejected', () => {
  const qs = sign({ auth_date: now(), user: JSON.stringify({ id: 1 }) }, 'other_token');
  assert.strictEqual(validateInitData(qs), null);
});

test('expired initData is rejected', () => {
  const old = (Math.floor(Date.now() / 1000) - 90000).toString();
  assert.strictEqual(
    validateInitData(sign({ auth_date: old, user: JSON.stringify({ id: 1 }) })),
    null
  );
});

test('missing/garbage hash is rejected without throwing', () => {
  assert.strictEqual(validateInitData('auth_date=1&user=%7B%7D&hash=zz'), null);
  assert.strictEqual(validateInitData(''), null);
  assert.strictEqual(validateInitData(undefined), null);
});
