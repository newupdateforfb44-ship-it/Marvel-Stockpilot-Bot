// services/auditService.js — append-only audit log
const { redis } = require('../db/redis');
const keys = require('../db/keys');

async function log(actorId, action, meta = {}) {
  const entry = {
    ts: new Date().toISOString(),
    actorId,
    action,
    meta,
  };
  try {
    await redis.lpush(keys.auditLog(), JSON.stringify(entry));
    await redis.ltrim(keys.auditLog(), 0, 4999);
  } catch (e) {
    console.error('[audit] failed', e.message);
  }
}

async function list(limit = 100, offset = 0) {
  try {
    const raw = await redis.lrange(keys.auditLog(), offset, offset + limit - 1);
    return raw.map((r) => (typeof r === 'string' ? JSON.parse(r) : r));
  } catch {
    return [];
  }
}

module.exports = { log, list };
