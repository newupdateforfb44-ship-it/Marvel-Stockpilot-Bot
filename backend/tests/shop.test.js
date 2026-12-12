// tests/shop.test.js — shop mode against a fake site (no network)
process.env.TELEGRAM_BOT_TOKEN = 'x';
process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
process.env.UPSTASH_REDIS_REST_TOKEN = 'x';
const fakeRedis = require('./helpers/fakeRedis');
fakeRedis.install();

const { test, beforeEach } = require('node:test');
const assert = require('node:assert');

// Fake site: patch the outbound call before the services load it
const safeHttp = require('../services/safeHttp');
const sent = [];
let balance = '10.00';
safeHttp.safeRequest = async (url, opts = {}) => {
  sent.push({ url, method: opts.method || 'GET', body: opts.body, headers: opts.headers || {} });
  const u = new URL(url);
  const json = (status, obj) => ({ status, statusText: 'x', headers: {}, body: JSON.stringify(obj), truncated: false, ms: 1 });
  if (u.pathname === '/api/products') {
    return json(200, { data: { items: [
      { id: 'p1', name: 'Game key', price: '5.00', stock: 3, currency: 'USD' },
      { id: 'p2', name: 'eSIM 1GB', price: '12.50', stock: 0, currency: 'USD' },
    ] } });
  }
  if (u.pathname === '/api/balance') return json(200, { data: { balance } });
  if (u.pathname === '/api/orders') return json(201, { order: 'o-1', key: 'ABCD-1234-SECRET' });
  return json(404, { error: 'nope' });
};

const apiSvc = require('../services/apiConsoleService');
const shop = require('../services/shopService');
const USER = 7;

beforeEach(() => {
  fakeRedis.reset();
  sent.length = 0;
  balance = '10.00';
});

async function setup() {
  const p = await apiSvc.createProfile(USER, { name: 'Shop', baseUrl: 'https://site.test/api', authType: 'bearer', apiKey: 'sk_test_key_9999' });
  await shop.setShop(USER, p.id, {
    listPath: '/products',
    itemsPath: 'data.items',
    stockField: 'stock',
    currencyField: 'currency',
    balancePath: '/balance',
    balanceField: 'data.balance',
    buyPath: '/orders',
    buyBody: '{"product_id":"{{id}}","quantity":"{{qty}}"}',
  });
  return p.id;
}

test('product list shows id, name, price, stock and balance', async () => {
  const id = await setup();
  const r = await shop.listProducts(USER, id);
  assert.strictEqual(r.products.length, 2);
  assert.deepStrictEqual(r.products[0], { id: 'p1', name: 'Game key', price: 5, currency: 'USD', stock: 3 });
  assert.strictEqual(r.balance, 10);
});

test('sends the key as a bearer token', async () => {
  const id = await setup();
  await shop.listProducts(USER, id);
  assert.strictEqual(sent[0].headers.Authorization, 'Bearer sk_test_key_9999');
});

test('purchase goes through when balance covers the price', async () => {
  const id = await setup();
  const r = await shop.buy(USER, id, { productId: 'p1', quantity: 2 });
  assert.strictEqual(r.status, 'purchased');
  assert.strictEqual(r.total, 10);
  assert.match(r.response, /ABCD-1234-SECRET/);
  const order = sent.find((s) => s.method === 'POST');
  assert.strictEqual(order.url, 'https://site.test/api/orders');
  assert.deepStrictEqual(JSON.parse(order.body), { product_id: 'p1', quantity: 2 });
});

test('purchase is refused when balance is short, and no order is sent', async () => {
  balance = '4.00';
  const id = await setup();
  const r = await shop.buy(USER, id, { productId: 'p1' });
  assert.strictEqual(r.status, 'insufficient');
  assert.ok(!sent.some((s) => s.method === 'POST'));
});

test('out of stock and unknown products are refused', async () => {
  const id = await setup();
  await assert.rejects(() => shop.buy(USER, id, { productId: 'p2' }), /Out of stock/);
  await assert.rejects(() => shop.buy(USER, id, { productId: 'nope' }), /not found/);
  await assert.rejects(() => shop.buy(USER, id, { productId: 'p1', quantity: 99 }), /1-50/);
});

test('a second tap while a purchase runs is blocked', async () => {
  const id = await setup();
  await fakeRedis.install; // no-op, keeps import used
  const { redis } = require('../db/redis');
  await redis.set(`lock:shop:${USER}:${id}:p1`, '1', { nx: true, ex: 60 });
  await assert.rejects(() => shop.buy(USER, id, { productId: 'p1' }), /already in progress/);
});

test('purchase responses are not stored in history', async () => {
  const id = await setup();
  await shop.buy(USER, id, { productId: 'p1' });
  const hist = JSON.stringify(await apiSvc.getHistory(USER));
  assert.ok(!hist.includes('ABCD-1234-SECRET'));
});

test('bad buy template and missing shop setup are rejected', async () => {
  assert.throws(() => shop.cleanShop({ buyBody: '{bad json' }), /valid JSON/);
  const p = await apiSvc.createProfile(USER, { baseUrl: 'https://site.test/api' });
  await assert.rejects(() => shop.listProducts(USER, p.id), /Set up the shop/);
});
