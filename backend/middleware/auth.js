// middleware/auth.js — Telegram initData validation
const crypto = require('crypto');
const env = require('../config/env');
const { safeGet, safeSet } = require('../db/redis');
const keys = require('../db/keys');

function validateInitData(initData) {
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
    .update(env.telegram.botToken)
    .digest();

  const expected = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  if (expected !== hash) return null;

  const authDate = parseInt(params.get('auth_date') || '0', 10);
  const ageSec = Math.floor(Date.now() / 1000) - authDate;
  if (ageSec > 86400) return null;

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
    await safeSet(
      keys.userRole(user.id),
      env.telegram.adminIds.includes(user.id) ? 'admin' : 'user'
    );
  } else {
    existing.firstName = user.first_name || existing.firstName;
    existing.lastName = user.last_name || existing.lastName;
    existing.username = user.username || existing.username;
    await safeSet(key, existing);
  }
  return existing;
}

async function telegramAuth(req, res, next) {
  const initData =
    req.header('X-Telegram-Init-Data') ||
    req.query.initData ||
    (req.body && req.body._initData);

  const valid = validateInitData(initData);
  if (!valid) {
    return res.status(401).json({ ok: false, error: 'Invalid Telegram auth' });
  }

  try {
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
