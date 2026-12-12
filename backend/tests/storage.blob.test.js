// tests/storage.blob.test.js — Upstash-backed file storage, blobs and encryption
process.env.TELEGRAM_BOT_TOKEN = 'x';
process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
process.env.UPSTASH_REDIS_REST_TOKEN = 'x';
const fakeRedis = require('./helpers/fakeRedis');
fakeRedis.install();

const { test, beforeEach } = require('node:test');
const assert = require('node:assert');
const storage = require('../services/storageService');
const crypto = require('../services/cryptoService');

const PID = '11111111-1111-1111-1111-111111111111';
beforeEach(() => fakeRedis.reset());

test('text files round-trip exactly, including numeric-looking content', async () => {
  await storage.writeFile(PID, 'a.txt', '123');
  await storage.writeFile(PID, 'b.json', '{"x":1}');
  assert.strictEqual(await storage.readFile(PID, 'a.txt'), '123');
  assert.strictEqual(await storage.readFile(PID, 'b.json'), '{"x":1}');
});

test('tree listing derives folders and sizes; move and delete work', async () => {
  await storage.writeFile(PID, 'src/index.js', 'hello');
  await storage.writeFile(PID, 'src/lib/util.js', 'x');
  await storage.writeFile(PID, 'package.json', '{}');
  const tree = await storage.listTree(PID, '.');
  const paths = tree.map((t) => t.path);
  assert.ok(paths.includes('src') && paths.includes('src/lib') && paths.includes('src/index.js'));
  assert.deepStrictEqual(tree.find((t) => t.path === 'src/index.js'), { path: 'src/index.js', type: 'file', size: 5 });

  await storage.movePath(PID, 'src', 'app');
  assert.strictEqual(await storage.readFile(PID, 'app/lib/util.js'), 'x');
  await assert.rejects(() => storage.readFile(PID, 'src/index.js'));

  await storage.deletePath(PID, 'app');
  assert.deepStrictEqual((await storage.listTree(PID, '.')).map((t) => t.path), ['package.json']);
});

test('binary files survive as bytes (zip archives need this)', async () => {
  const bin = Buffer.from([0, 255, 1, 2, 0xc3, 0x28, 0]);
  await storage.writeFilesBulk(PID, [{ path: 'img.bin', data: bin }]);
  const all = await storage.readAllFiles(PID);
  assert.ok(all[0].data.equals(bin));
});

test('path traversal and root deletion are refused', async () => {
  await assert.rejects(() => storage.writeFile(PID, '../evil.js', 'x'));
  await assert.rejects(() => storage.writeFile(PID, '/etc/passwd', 'x'));
  await assert.rejects(() => storage.deletePath(PID, ''));
  await assert.rejects(() => storage.deletePath(PID, '.'));
});

test('oversized files are refused before they reach Redis', async () => {
  const big = Buffer.alloc(storage.MAX_FILE_BYTES + 1, 'a');
  await assert.rejects(() => storage.writeFilesBulk(PID, [{ path: 'big.bin', data: big }]), /too large/);
});

test('blobs of several chunks round-trip', async () => {
  const buf = Buffer.alloc(700 * 1024);
  for (let i = 0; i < buf.length; i++) buf[i] = i % 251;
  await storage.saveBlob('snap:test', buf);
  assert.ok((await storage.loadBlob('snap:test')).equals(buf));
  await storage.deleteBlob('snap:test');
  assert.strictEqual(await storage.loadBlob('snap:test'), null);
});

test('API key encryption round-trips and never stores plaintext', () => {
  const secret = 'sk_live_super_secret_123456';
  const token = crypto.encrypt(secret);
  assert.ok(!token.includes(secret));
  assert.strictEqual(crypto.decrypt(token), secret);
  const again = crypto.encrypt(secret);
  assert.notStrictEqual(token, again); // random IV each time
  assert.throws(() => crypto.decrypt(token.slice(0, -4) + 'AAAA'));
});
