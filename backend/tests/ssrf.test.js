// tests/ssrf.test.js — private IP blocking
const { test } = require('node:test');
const assert = require('node:assert');
const { isPrivateIp, validateUrl } = require('../services/ssrfGuard');

test('private IPv4 ranges are blocked', () => {
  assert.strictEqual(isPrivateIp('127.0.0.1'), true);
  assert.strictEqual(isPrivateIp('10.0.0.5'), true);
  assert.strictEqual(isPrivateIp('192.168.1.1'), true);
  assert.strictEqual(isPrivateIp('172.16.0.1'), true);
  assert.strictEqual(isPrivateIp('169.254.1.1'), true);
});

test('public IPv4 passes', () => {
  assert.strictEqual(isPrivateIp('8.8.8.8'), false);
  assert.strictEqual(isPrivateIp('1.1.1.1'), false);
});

test('localhost hostnames rejected by validateUrl', async () => {
  await assert.rejects(() => validateUrl('http://localhost:8080/admin'));
});

test('file protocol rejected', async () => {
  await assert.rejects(() => validateUrl('file:///etc/passwd'));
});

test('private IP URL rejected', async () => {
  await assert.rejects(() => validateUrl('http://10.0.0.1/secret'));
});

test('extra private ranges and mapped IPv6 are blocked', () => {
  assert.strictEqual(isPrivateIp('100.64.0.1'), true);   // CGNAT
  assert.strictEqual(isPrivateIp('::ffff:127.0.0.1'), true);
  assert.strictEqual(isPrivateIp('::'), true);
  assert.strictEqual(isPrivateIp('fe80::1'), true);
  assert.strictEqual(isPrivateIp('2606:4700:4700::1111'), false);
});

test('bracketed IPv6 loopback rejected by validateUrl', async () => {
  await assert.rejects(() => validateUrl('http://[::1]:3000/'));
});
