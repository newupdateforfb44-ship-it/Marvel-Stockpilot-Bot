// services/storageService.js — project files stored in Upstash Redis.
// Why Redis: Render's free plan has no persistent disks, so anything on local
// disk is lost on redeploy. Every project file lives in one Redis hash
// (`project:<id>:files`, field = relative path). Values are wrapped as
// { t, c } so Upstash's automatic JSON handling can never turn "123" into 123.
const path = require('path');
const { redis } = require('../db/redis');
const keys = require('../db/keys');

const MAX_FILE_BYTES = 512 * 1024; // per file, raw bytes (keeps each Upstash request small)
const BATCH_BYTES = 400 * 1024;    // max raw bytes per hset call during bulk writes

// Keys are unique per project; the hash itself is the project directory.
function filesKey(projectId) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(projectId))) throw new Error('Bad project id');
  return keys.projectFiles(projectId);
}

// Normalise a user-supplied relative path. Returns '' for the project root.
function normPath(relPath) {
  if (typeof relPath !== 'string' || !relPath) throw new Error('path required');
  if (relPath.includes('\0')) throw new Error('Invalid path');
  const n = path.posix.normalize(relPath.replace(/\\/g, '/')).replace(/^\.\/+/, '');
  if (n === '.' || n === '') return '';
  if (n.startsWith('/') || n === '..' || n.startsWith('../')) throw new Error('Path traversal blocked');
  return n.replace(/\/+$/, '');
}

// Kept for callers that validated a path before touching storage
function safeJoin(projectId, relPath) {
  return path.posix.join(String(projectId), normPath(relPath || '.') || '.');
}

function encode(buf) {
  // Text files stay readable in Redis; anything that isn't clean UTF-8 is base64
  const text = buf.toString('utf8');
  if (!text.includes('�') && Buffer.from(text, 'utf8').equals(buf)) return { t: 'u', c: text };
  return { t: 'b', c: buf.toString('base64') };
}

function decode(v) {
  if (v == null) return null;
  const o = typeof v === 'string' ? { t: 'u', c: v } : v;
  return o.t === 'b' ? Buffer.from(o.c, 'base64') : Buffer.from(o.c, 'utf8');
}

async function ensureProjectDir(projectId) {
  filesKey(projectId);
  return projectId;
}

async function writeFile(projectId, relPath, content) {
  if (typeof content !== 'string') throw new Error('content must be a string');
  await writeFilesBulk(projectId, [{ path: relPath, data: Buffer.from(content, 'utf8') }]);
}

// entries: [{ path, data: Buffer }] — written in batches to keep requests small
async function writeFilesBulk(projectId, entries) {
  const key = filesKey(projectId);
  let batch = {};
  let bytes = 0;
  const flush = async () => {
    if (Object.keys(batch).length) await redis.hset(key, batch);
    batch = {};
    bytes = 0;
  };
  for (const e of entries) {
    const n = normPath(e.path);
    if (!n) throw new Error('Invalid path');
    if (e.data.length > MAX_FILE_BYTES) throw new Error(`File too large: ${n} (max 512KB per file)`);
    if (bytes + e.data.length > BATCH_BYTES) await flush();
    batch[n] = encode(e.data);
    bytes += e.data.length;
  }
  await flush();
}

async function readFile(projectId, relPath) {
  const n = normPath(relPath);
  if (!n) throw new Error('Path is a directory');
  const key = filesKey(projectId);
  const v = await redis.hget(key, n);
  if (v == null) {
    // maybe it's a directory
    const names = await redis.hkeys(key);
    if (names.some((f) => f.startsWith(n + '/'))) throw new Error('Path is a directory');
    throw new Error('File not found');
  }
  return decode(v).toString('utf8');
}

// Every file as { path, data } — used for zips and snapshots
async function readAllFiles(projectId) {
  const all = (await redis.hgetall(filesKey(projectId))) || {};
  return Object.keys(all)
    .sort()
    .map((p) => ({ path: p, data: decode(all[p]) }));
}

async function listTree(projectId, relPath = '.') {
  const all = (await redis.hgetall(filesKey(projectId))) || {};
  const n = normPath(relPath || '.');
  const prefix = n ? n + '/' : '';
  const dirs = new Set();
  const out = [];
  for (const full of Object.keys(all).sort()) {
    if (prefix && !full.startsWith(prefix)) continue;
    const rel = full.slice(prefix.length);
    if (!rel) continue;
    const parts = rel.split('/');
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
    out.push({ path: rel, type: 'file', size: decode(all[full]).length });
  }
  const dirList = [...dirs].sort().map((d) => ({ path: d, type: 'dir' }));
  return [...dirList, ...out];
}

async function deletePath(projectId, relPath) {
  // An empty/'.' path is the project root — refuse, that would wipe the project.
  const n = normPath(relPath);
  if (!n) throw new Error('Refusing to delete project root');
  const key = filesKey(projectId);
  const names = await redis.hkeys(key);
  const victims = names.filter((f) => f === n || f.startsWith(n + '/'));
  for (let i = 0; i < victims.length; i += 100) await redis.hdel(key, ...victims.slice(i, i + 100));
}

async function movePath(projectId, from, to) {
  if (!from || !to) throw new Error('from and to required');
  const src = normPath(from);
  const dst = normPath(to);
  if (!src || !dst) throw new Error('Invalid path');
  const key = filesKey(projectId);
  const all = (await redis.hgetall(key)) || {};
  const moves = Object.keys(all).filter((f) => f === src || f.startsWith(src + '/'));
  if (!moves.length) throw new Error('Path not found');
  const add = {};
  for (const f of moves) add[dst + f.slice(src.length)] = all[f];
  await writeRaw(key, add);
  // remove old names that the move did not overwrite with a new name
  const stale = moves.filter((f) => !Object.prototype.hasOwnProperty.call(add, f));
  for (let i = 0; i < stale.length; i += 100) await redis.hdel(key, ...stale.slice(i, i + 100));
}

async function writeRaw(key, obj) {
  const entries = Object.entries(obj);
  for (let i = 0; i < entries.length; i += 50) {
    await redis.hset(key, Object.fromEntries(entries.slice(i, i + 50)));
  }
}

async function removeProject(projectId) {
  await redis.del(filesKey(projectId));
}

// ---- Blob helper: large binary blobs (zip snapshots) split into hash chunks ----
const BLOB_CHUNK = 256 * 1024;

async function saveBlob(key, buf) {
  await redis.del(key);
  const obj = {};
  let idx = 0;
  for (let off = 0; off < buf.length; off += BLOB_CHUNK) {
    obj[String(idx++).padStart(6, '0')] = { b: buf.subarray(off, off + BLOB_CHUNK).toString('base64') };
  }
  if (!idx) obj['000000'] = { b: '' };
  await writeRaw(key, obj);
}

async function loadBlob(key) {
  const all = await redis.hgetall(key);
  if (!all || !Object.keys(all).length) return null;
  const parts = Object.keys(all)
    .sort()
    .map((k) => Buffer.from((typeof all[k] === 'string' ? JSON.parse(all[k]) : all[k]).b, 'base64'));
  return Buffer.concat(parts);
}

async function deleteBlob(key) {
  await redis.del(key);
}

module.exports = {
  MAX_FILE_BYTES,
  normPath,
  safeJoin,
  ensureProjectDir,
  writeFile,
  writeFilesBulk,
  readFile,
  readAllFiles,
  listTree,
  deletePath,
  movePath,
  removeProject,
  saveBlob,
  loadBlob,
  deleteBlob,
};
