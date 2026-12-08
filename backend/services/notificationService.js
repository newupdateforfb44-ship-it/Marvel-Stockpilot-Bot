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
  const all = await list(userId, 200);
  const updated = all.map((n) => (n.id === noteId ? { ...n, read: true } : n));
  try {
    const key = keys.userNotifications(userId);
    await redis.del(key);
    for (let i = updated.length - 1; i >= 0; i--) {
      await redis.lpush(key, JSON.stringify(updated[i]));
    }
  } catch (e) {
    console.error('[notif] markRead failed', e.message);
  }
}

module.exports = { send, list, markRead };
