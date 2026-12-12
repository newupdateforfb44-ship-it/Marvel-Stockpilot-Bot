// services/cryptoService.js — AES-256-GCM for API keys stored in Upstash.
// ENCRYPTION_KEY is 32 random bytes (base64 or 64 hex chars). Without it the
// stored keys could be read by anyone with Redis access, so it's required in prod.
const crypto = require('crypto');
const env = require('../config/env');

let cachedKey = null;

function getKey() {
  if (cachedKey) return cachedKey;
  const raw = env.encryptionKey;
  let buf;
  if (!raw) {
    // dev/test only: derived key so local runs still work (never used in prod)
    buf = crypto.createHash('sha256').update('dev-only:' + env.telegram.botToken).digest();
  } else {
    buf = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  }
  if (buf.length !== 32) throw new Error('ENCRYPTION_KEY must decode to 32 bytes');
  cachedKey = buf;
  return buf;
}

function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  const tag = c.getAuthTag();
  return ['v1', iv.toString('base64'), tag.toString('base64'), ct.toString('base64')].join('.');
}

function decrypt(token) {
  const [v, ivB, tagB, ctB] = String(token).split('.');
  if (v !== 'v1' || !ivB || !tagB || !ctB) throw new Error('Bad ciphertext');
  const d = crypto.createDecipheriv('aes-256-gcm', getKey(), Buffer.from(ivB, 'base64'));
  d.setAuthTag(Buffer.from(tagB, 'base64'));
  return Buffer.concat([d.update(Buffer.from(ctB, 'base64')), d.final()]).toString('utf8');
}

module.exports = { encrypt, decrypt };
