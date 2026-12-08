// db/redis.js — single Upstash client
const { Redis } = require('@upstash/redis');
const env = require('../config/env');

const redis = new Redis({
  url: env.redis.url,
  token: env.redis.token,
});

async function safeGet(key) {
  try {
    return await redis.get(key);
  } catch (err) {
    console.error('[redis] get failed', key, err.message);
    return null;
  }
}

async function safeSet(key, value, opts) {
  try {
    if (opts) return await redis.set(key, value, opts);
    return await redis.set(key, value);
  } catch (err) {
    console.error('[redis] set failed', key, err.message);
    return null;
  }
}

async function safeDel(key) {
  try {
    return await redis.del(key);
  } catch (err) {
    console.error('[redis] del failed', key, err.message);
    return null;
  }
}

module.exports = { redis, safeGet, safeSet, safeDel };
