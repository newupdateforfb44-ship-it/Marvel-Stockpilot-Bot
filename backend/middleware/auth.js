// middleware/auth.js — Telegram initData validation
const crypto = require('crypto');
const env = require('../config/env');
const { safeGet, safeSet } = require('../db/redis');
const keys = require('../db/keys');

function validateInitData(initData, botToken = env.telegram.botToken) {
  if (!initData || typeof initData !== 'string') return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const pairs = [];
  for (const [k, v] of params.entries()) {
    pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const expected = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest();

  let given;
  try {
    given = Buffer.from(hash, 'hex');
  } catch {
    return null;
  }
  // constant-time compare (length check first — timingSafeEqual throws otherwise)
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return null;
  }

  const authDate = parseInt(params.get('auth_date') || '0', 10);
  const ageSec = Math.floor(Date.now() / 1000) - authDate;
  if (!authDate || ageSec > 86400) return null;

  let user = null;
  try {
    user = JSON.parse(params.get('user') || 'null');
  } catch {
    return null;
  }
  if (!user || !user.id) return null;

  return { user, authDate };
}

async function ensureUser(user) {
  const key = keys.user(user.id);
  const isAdminId = env.telegram.adminIds.includes(Number(user.id));
  let existing = await safeGet(key);

  if (!existing) {
    existing = {
      id: user.id,
      firstName: user.first_name || '',
      lastName: user.last_name || '',
      username: user.username || '',
      languageCode: user.language_code || 'en',
      isPremium: !!user.is_premium,
      createdAt: new Date().toISOString(),
    };
    await safeSet(key, existing);
    await safeSet(keys.userRole(user.id), isAdminId ? 'admin' : 'user');
    return existing;
  }

  // Only write when something actually changed (was: a Redis write per request)
  const next = {
    ...existing,
    firstName: user.first_name || existing.firstName,
    lastName: user.last_name || existing.lastName,
    username: user.username || existing.username,
  };
  if (
    next.firstName !== existing.firstName ||
    next.lastName !== existing.lastName ||
    next.username !== existing.username
  ) {
    await safeSet(key, next);
  }

  // Ids added to ADMIN_TELEGRAM_IDS later get promoted on next login
  if (isAdminId) {
    const role = await safeGet(keys.userRole(user.id));
    if (role !== 'admin') await safeSet(keys.userRole(user.id), 'admin');
  }
  return next;
}

async function telegramAuth(req, res, next) {
  // NOTE: query-string initData removed — it ends up in access logs.
  const initData =
    req.header('X-Telegram-Init-Data') || (req.body && req.body._initData);

  const valid = validateInitData(initData);
  if (!valid) {
    return res.status(401).json({ ok: false, error: 'Invalid Telegram auth' });
  }

  try {
    const suspended = await safeGet(`user:${valid.user.id}:suspended`);
    if (suspended === true || suspended === 'true') {
      return res.status(403).json({ ok: false, error: 'Account suspended' });
    }
    const profile = await ensureUser(valid.user);
    req.telegramUser = valid.user;
    req.user = profile;
    next();
  } catch (err) {
    console.error('[auth] ensureUser failed', err.message);
    res.status(500).json({ ok: false, error: 'Auth lookup failed' });
  }
}

module.exports = { telegramAuth, validateInitData };
