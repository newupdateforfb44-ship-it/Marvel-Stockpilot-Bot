// tests/helpers/fakeRedis.js — in-memory stand-in for Upstash, so tests never
// touch the network. Values are JSON-encoded and decoded like Upstash's
// automatic (de)serialisation, so the same code paths are exercised.
const { redis } = require('../../db/redis');

const data = new Map(); // key -> string | Map(field -> string)

const enc = (v) => JSON.stringify(v);
const dec = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
};

const fake = {
  async get(k) {
    const v = data.get(k);
    return v === undefined || v instanceof Map ? null : dec(v);
  },
  async set(k, v, opts = {}) {
    if (opts.nx && data.has(k)) return null;
    data.set(k, enc(v));
    return 'OK';
  },
  async del(...keys) {
    let n = 0;
    for (const k of keys.flat()) if (data.delete(k)) n++;
    return n;
  },
  async incr(k) {
    const n = (Number(dec(data.get(k) ?? '0')) || 0) + 1;
    data.set(k, enc(n));
    return n;
  },
  async expire() {
    return 1;
  },
  async hset(k, obj) {
    if (!data.has(k)) data.set(k, new Map());
    const h = data.get(k);
    let n = 0;
    for (const [f, v] of Object.entries(obj)) {
      if (!h.has(f)) n++;
      h.set(f, enc(v));
    }
    return n;
  },
  async hget(k, f) {
    const h = data.get(k);
    return h instanceof Map && h.has(f) ? dec(h.get(f)) : null;
  },
  async hdel(k, ...fields) {
    const h = data.get(k);
    if (!(h instanceof Map)) return 0;
    let n = 0;
    for (const f of fields.flat()) if (h.delete(f)) n++;
    if (h.size === 0) data.delete(k);
    return n;
  },
  async hkeys(k) {
    const h = data.get(k);
    return h instanceof Map ? [...h.keys()] : [];
  },
  async hgetall(k) {
    const h = data.get(k);
    if (!(h instanceof Map) || h.size === 0) return null;
    const out = {};
    for (const [f, v] of h) out[f] = dec(v);
    return out;
  },
};

// Replace the real client's methods on the shared instance
function install() {
  Object.assign(redis, fake);
}

function reset() {
  data.clear();
}

module.exports = { install, reset };
