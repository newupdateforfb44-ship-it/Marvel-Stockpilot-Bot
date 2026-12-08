// services/notificationService.js — per-user in-app notifications
const { redis, safeGet } = require('../db/redis');
const keys = require('../db/keys');
const crypto = require('crypto');

async function send(userId, { type, title, body, link }) {
  const note = {
    id: crypto.randomUUID(),
    ts: new Date().toISOString(),
    type: type || 'info',
    title: title || '',
    body: body || '',
    link: link || '',
    read: false,
  };
  try {
    await redis.lpush(keys.userNotifications(userId), JSON.stringify(note));
    await redis.ltrim(keys.userNotifications(userId), 0, 199);
  } catch (e) {
    console.error('[notif] send failed', e.message);
  }
  return note;
}

async function list(userId, limit = 50) {
  try {
    const raw = await redis.lrange(keys.userNotifications(userId), 0, limit - 1);
    return raw.map((r) => (typeof r === 'string' ? JSON.parse(r) : r));
  } catch {
    return [];
  }
}

async function markRead(userId, noteId) {
  // Edit the one entry in place (LSET). The old version DEL'd the whole list and
  // re-pushed it, which lost every notification if it failed midway.
  const key = keys.userNotifications(userId);
  try {
    const raw = await redis.lrange(key, 0, 199);
    for (let i = 0; i < raw.length; i++) {
      const n = typeof raw[i] === 'string' ? JSON.parse(raw[i]) : raw[i];
      if (n && n.id === noteId) {
        if (!n.read) await redis.lset(key, i, JSON.stringify({ ...n, read: true }));
        return true;
      }
    }
  } catch (e) {
    console.error('[notif] markRead failed', e.message);
  }
  return false;
}

module.exports = { send, list, markRead };
