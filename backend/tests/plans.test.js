// tests/plans.test.js — plan definitions sanity
// planService -> db/redis -> config/env, which throws without these
process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || 'x';
process.env.UPSTASH_REDIS_REST_URL = process.env.UPSTASH_REDIS_REST_URL || 'https://example.upstash.io';
process.env.UPSTASH_REDIS_REST_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || 'x';
const { test } = require('node:test');
const assert = require('node:assert');
const { PLANS } = require('../services/planService');

test('all plans have required keys', () => {
  for (const [id, plan] of Object.entries(PLANS)) {
    assert.strictEqual(plan.id, id);
    assert.strictEqual(typeof plan.maxBots, 'number');
    assert.strictEqual(typeof plan.maxBackups, 'number');
    assert.strictEqual(typeof plan.apiLabDaily, 'number');
    assert.strictEqual(typeof plan.weblookupDaily, 'number');
    assert.strictEqual(typeof plan.scheduledRestart, 'boolean');
  }
});

test('pro plan has more bots than free', () => {
  assert.ok(PLANS.pro.maxBots > PLANS.free.maxBots);
});
