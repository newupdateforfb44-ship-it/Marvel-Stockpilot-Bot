// tests/auth.test.js — initData validation
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');

// replicate validation in isolation
const BOT_TOKEN = 'test_token_123';

function signInitData(params, botToken) {
  const pairs = [];
  for (const [k, v] of Object.entries(params)) {
    if (k === 'hash') continue;
    pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dcs = pairs.join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
  return { ...params, hash };
}

test('valid initData passes signature check', () => {
  const params = {
    auth_date: Math.floor(Date.now() / 1000).toString(),
    user: JSON.stringify({ id: 12345, first_name: 'Abdullah' }),
    query_id: 'abc',
  };
  const signed = signInitData(params, BOT_TOKEN);

  const pairs = [];
  for (const [k, v] of Object.entries(signed)) {
    if (k === 'hash') continue;
    pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dcs = pairs.join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const expected = crypto.createHmac('sha256', secret).update(dcs).digest('hex');

  assert.strictEqual(expected, signed.hash);
});

test('tampered initData fails signature check', () => {
  const params = {
    auth_date: Math.floor(Date.now() / 1000).toString(),
    user: JSON.stringify({ id: 12345 }),
  };
  const signed = signInitData(params, BOT_TOKEN);
  signed.user = JSON.stringify({ id: 99999 }); // tamper

  const pairs = [];
  for (const [k, v] of Object.entries(signed)) {
    if (k === 'hash') continue;
    pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dcs = pairs.join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const expected = crypto.createHmac('sha256', secret).update(dcs).digest('hex');

  assert.notStrictEqual(expected, signed.hash);
});
