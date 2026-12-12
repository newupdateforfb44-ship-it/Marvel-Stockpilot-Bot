// tests/apiconsole.test.js — profiles, key handling, docs parsing, URL building
process.env.TELEGRAM_BOT_TOKEN = 'x';
process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
process.env.UPSTASH_REDIS_REST_TOKEN = 'x';
const fakeRedis = require('./helpers/fakeRedis');
fakeRedis.install();

const { test, beforeEach } = require('node:test');
const assert = require('node:assert');
const svc = require('../services/apiConsoleService');

const USER = 42;
beforeEach(() => fakeRedis.reset());

test('profile is created without ever returning the key', async () => {
  const p = await svc.createProfile(USER, { name: 'Shop', baseUrl: 'https://api.example.com/', authType: 'bearer', apiKey: 'abcd1234secret' });
  assert.strictEqual(p.baseUrl, 'https://api.example.com');
  assert.strictEqual(p.hasKey, true);
  assert.strictEqual(p.keyHint, '…cret');
  assert.strictEqual(p.keyEnc, undefined);
  const raw = JSON.stringify(await svc.getProfiles(USER));
  assert.ok(!raw.includes('abcd1234secret'));
});

test('base URL must be a plain http(s) URL without credentials', async () => {
  await assert.rejects(() => svc.createProfile(USER, { baseUrl: 'ftp://x.com' }));
  await assert.rejects(() => svc.createProfile(USER, { baseUrl: 'https://user:pw@x.com' }));
  await assert.rejects(() => svc.createProfile(USER, { baseUrl: 'not a url' }));
});

test('updating a profile keeps the key unless a new one is given', async () => {
  const p = await svc.createProfile(USER, { name: 'A', baseUrl: 'https://a.com', apiKey: 'first-key-0001' });
  await svc.updateProfile(USER, p.id, { name: 'B' });
  const list = await svc.getProfiles(USER);
  assert.strictEqual(list[0].name, 'B');
  assert.ok(list[0].keyEnc);
  await svc.updateProfile(USER, p.id, { clearKey: true });
  assert.strictEqual((await svc.getProfiles(USER))[0].keyEnc, null);
});

test('another user cannot see or change your profiles', async () => {
  const p = await svc.createProfile(USER, { baseUrl: 'https://a.com' });
  assert.deepStrictEqual(await svc.getProfiles(999), []);
  await assert.rejects(() => svc.updateProfile(999, p.id, { name: 'hack' }), /not found/);
  await assert.rejects(() => svc.saveRequest(999, p.id, { method: 'GET', path: '/' }), /not found/);
});

test('URL building fills path params, encodes them and adds query', () => {
  const profile = { baseUrl: 'https://api.example.com/v1' };
  const url = svc.buildUrl(profile, { path: '/orders/{id}/items', pathParams: { id: 'a/b 1' }, query: { page: '2', empty: '' } });
  assert.strictEqual(url.toString(), 'https://api.example.com/v1/orders/a%2Fb%201/items?page=2');
  assert.throws(() => svc.buildUrl(profile, { path: '/orders/{id}', pathParams: {} }), /Missing path value/);
  assert.throws(() => svc.buildUrl({ baseUrl: '' }, { path: '/x' }), /base URL/);
});

test('OpenAPI docs produce an endpoint list with params', () => {
  const spec = {
    openapi: '3.0.0',
    servers: [{ url: 'https://shop.example.com/api' }],
    paths: {
      '/items/{id}': {
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        get: { summary: 'Get item', parameters: [{ name: 'expand', in: 'query', schema: { type: 'boolean' } }] },
        delete: { summary: 'Delete item' },
      },
      '/items': { post: { summary: 'Create item', requestBody: { content: {} } } },
    },
  };
  const r = svc.parseOpenApi(JSON.stringify(spec));
  assert.strictEqual(r.baseUrl, 'https://shop.example.com/api');
  assert.strictEqual(r.endpoints.length, 3);
  const get = r.endpoints.find((e) => e.method === 'GET');
  assert.strictEqual(get.path, '/items/{id}');
  assert.deepStrictEqual(get.params.map((p) => p.name), ['id', 'expand']);
  assert.strictEqual(r.endpoints.find((e) => e.method === 'POST').hasBody, true);
});

test('non-OpenAPI docs are kept as reference and parse to no endpoints', () => {
  assert.deepStrictEqual(svc.parseOpenApi('GET /x returns json').endpoints, []);
  assert.deepStrictEqual(svc.parseOpenApi('{"hello":1}').endpoints, []);
});

test('docs import sets the base URL when the profile has none', async () => {
  const p = await svc.createProfile(USER, { name: 'NoUrl' });
  const spec = JSON.stringify({ openapi: '3.0.0', servers: [{ url: 'https://api.docs.test' }], paths: { '/a': { get: {} } } });
  const r = await svc.setDocs(USER, p.id, { text: spec });
  assert.strictEqual(r.profile.baseUrl, 'https://api.docs.test');
  assert.strictEqual(r.profile.endpoints.length, 1);
  assert.strictEqual(await svc.getDocs(USER, p.id), spec);
});

test('saved requests are stored per profile and can be deleted', async () => {
  const p = await svc.createProfile(USER, { baseUrl: 'https://a.com' });
  const r = await svc.saveRequest(USER, p.id, { name: 'Get order', method: 'get', path: '/orders/{id}', pathParams: { id: 7 } });
  assert.strictEqual(r.method, 'GET');
  assert.strictEqual((await svc.getRequests(USER, p.id)).length, 1);
  await svc.deleteRequest(USER, p.id, r.id);
  assert.deepStrictEqual(await svc.getRequests(USER, p.id), []);
});
