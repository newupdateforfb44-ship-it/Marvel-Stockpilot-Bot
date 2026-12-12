// services/apiConsoleService.js — API profiles (base URL + encrypted key), docs
// import (OpenAPI JSON or plain text), saved requests, history and sending.
// Keys are encrypted at rest and never returned to the browser.
const crypto = require('crypto');
const { safeGet, safeSet } = require('../db/redis');
const keys = require('../db/keys');
const { encrypt, decrypt } = require('./cryptoService');
const { safeRequest } = require('./safeHttp');
const planSvc = require('./planService');

const MAX_PROFILES = 20;
const MAX_REQUESTS = 50;
const MAX_HISTORY = 30;
const MAX_DOCS_BYTES = 1024 * 1024;
const AUTH_TYPES = ['none', 'bearer', 'header', 'query'];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'];
const BLOCKED_HEADERS = new Set(['host', 'content-length', 'connection', 'transfer-encoding']);

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\r\n\0]/g, ' ').trim().slice(0, max) : '');

function cleanBaseUrl(v) {
  const s = str(v, 300).replace(/\/+$/, '');
  if (!s) return '';
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new Error('Base URL must be a full URL like https://api.example.com');
  }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Base URL must be http or https');
  if (u.username || u.password) throw new Error('Put credentials in the key field, not in the URL');
  return s;
}

const hint = (k) => (k && k.length > 4 ? '…' + k.slice(-4) : k ? '…' : '');

// What the browser may see
function publicProfile(p) {
  const { keyEnc, ...rest } = p;
  return { ...rest, hasKey: !!keyEnc };
}

async function getProfiles(userId) {
  return (await safeGet(keys.apiProfiles(userId))) || [];
}

async function saveProfiles(userId, list) {
  await safeSet(keys.apiProfiles(userId), list);
}

async function findProfile(userId, id) {
  const p = (await getProfiles(userId)).find((x) => x.id === id);
  if (!p) throw new Error('Profile not found');
  return p;
}

async function createProfile(userId, input = {}) {
  const list = await getProfiles(userId);
  if (list.length >= MAX_PROFILES) throw new Error(`Profile limit reached (${MAX_PROFILES})`);
  const authType = AUTH_TYPES.includes(input.authType) ? input.authType : 'bearer';
  const apiKey = str(input.apiKey, 2000);
  const profile = {
    id: crypto.randomUUID(),
    name: str(input.name, 60) || 'Untitled API',
    baseUrl: cleanBaseUrl(input.baseUrl),
    authType,
    authName: str(input.authName, 60) || (authType === 'query' ? 'api_key' : 'X-API-Key'),
    keyEnc: apiKey ? encrypt(apiKey) : null,
    keyHint: hint(apiKey),
    endpoints: [],
    docsSource: null,
    createdAt: new Date().toISOString(),
  };
  await saveProfiles(userId, [...list, profile]);
  return publicProfile(profile);
}

async function updateProfile(userId, id, patch = {}) {
  const list = await getProfiles(userId);
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) throw new Error('Profile not found');
  const p = { ...list[i] };
  if (patch.name !== undefined) p.name = str(patch.name, 60) || p.name;
  if (patch.baseUrl !== undefined) p.baseUrl = cleanBaseUrl(patch.baseUrl);
  if (patch.authType !== undefined && AUTH_TYPES.includes(patch.authType)) p.authType = patch.authType;
  if (patch.authName !== undefined) p.authName = str(patch.authName, 60) || p.authName;
  if (patch.clearKey) {
    p.keyEnc = null;
    p.keyHint = '';
  } else if (typeof patch.apiKey === 'string' && patch.apiKey.trim()) {
    const k = str(patch.apiKey, 2000);
    p.keyEnc = encrypt(k);
    p.keyHint = hint(k);
  }
  list[i] = p;
  await saveProfiles(userId, list);
  return publicProfile(p);
}

async function deleteProfile(userId, id) {
  const list = await getProfiles(userId);
  await saveProfiles(userId, list.filter((x) => x.id !== id));
  await safeSet(`user:${userId}:apidocs:${id}`, null);
  await safeSet(`user:${userId}:apireqs:${id}`, null);
}

// ---- Docs ----

async function fetchDocsUrl(url) {
  const r = await safeRequest(url, {
    headers: { Accept: 'application/json, text/plain, */*' },
    maxBytes: MAX_DOCS_BYTES,
    timeoutMs: 15000,
  });
  if (r.status >= 400) throw new Error(`Docs URL returned ${r.status}`);
  return r.body;
}

// Pull endpoints out of an OpenAPI 3 / Swagger 2 JSON document
function parseOpenApi(text) {
  let spec;
  try {
    spec = JSON.parse(text);
  } catch {
    return { endpoints: [], baseUrl: '', note: 'Not JSON. Paste the OpenAPI spec as JSON (YAML not supported); plain-text docs are kept as reference.' };
  }
  if (!spec || (!spec.openapi && !spec.swagger) || typeof spec.paths !== 'object') {
    return { endpoints: [], baseUrl: '', note: 'Not an OpenAPI/Swagger document. Plain-text docs are kept as reference.' };
  }
  const resolve = (o) => {
    if (o && o.$ref && typeof o.$ref === 'string' && o.$ref.startsWith('#/')) {
      return o.$ref.slice(2).split('/').reduce((acc, k) => (acc ? acc[k.replace(/~1/g, '/').replace(/~0/g, '~')] : undefined), spec) || {};
    }
    return o || {};
  };
  const baseUrl = spec.servers?.[0]?.url || (spec.host ? `${spec.schemes?.[0] || 'https'}://${spec.host}${spec.basePath || ''}` : '');
  const endpoints = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    const shared = resolve(item).parameters || [];
    for (const m of ['get', 'post', 'put', 'patch', 'delete', 'head']) {
      const op = item[m];
      if (!op) continue;
      const params = [...shared, ...(op.parameters || [])].map(resolve).map((p) => ({
        name: String(p.name || ''),
        in: String(p.in || ''),
        required: !!p.required,
        type: p.schema?.type || p.type || '',
        description: str(p.description || '', 160),
      }));
      endpoints.push({
        method: m.toUpperCase(),
        path: String(path).slice(0, 300),
        summary: str(op.summary || op.description || op.operationId || '', 160),
        params: params.filter((p) => p.name).slice(0, 30),
        hasBody: !!op.requestBody || params.some((p) => p.in === 'body'),
      });
      if (endpoints.length >= 500) break;
    }
    if (endpoints.length >= 500) break;
  }
  return { endpoints, baseUrl: str(baseUrl, 300), note: `${endpoints.length} endpoints found` };
}

async function setDocs(userId, id, { text, url } = {}) {
  const list = await getProfiles(userId);
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) throw new Error('Profile not found');
  let raw = text;
  let source = 'text';
  if (typeof url === 'string' && url.trim()) {
    raw = await fetchDocsUrl(url.trim());
    source = url.trim().slice(0, 300);
  }
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('Paste the docs or give a docs URL');
  if (Buffer.byteLength(raw, 'utf8') > MAX_DOCS_BYTES) throw new Error('Docs too large (1MB max)');
  const parsed = parseOpenApi(raw);
  await safeSet(`user:${userId}:apidocs:${id}`, raw);
  const p = { ...list[i], endpoints: parsed.endpoints, docsSource: source, docsUpdatedAt: new Date().toISOString() };
  if (!p.baseUrl && parsed.baseUrl) {
    try {
      p.baseUrl = cleanBaseUrl(parsed.baseUrl);
    } catch {
      /* ignore bad server URL */
    }
  }
  list[i] = p;
  await saveProfiles(userId, list);
  return { profile: publicProfile(p), note: parsed.note, chars: raw.length };
}

async function getDocs(userId, id) {
  await findProfile(userId, id);
  return (await safeGet(`user:${userId}:apidocs:${id}`)) || '';
}

// ---- Saved requests ----

async function getRequests(userId, id) {
  return (await safeGet(`user:${userId}:apireqs:${id}`)) || [];
}

async function saveRequest(userId, id, input = {}) {
  await findProfile(userId, id);
  const list = await getRequests(userId, id);
  const method = String(input.method || 'GET').toUpperCase();
  if (!METHODS.includes(method)) throw new Error('Unsupported method');
  const item = {
    id: crypto.randomUUID(),
    name: str(input.name, 60) || `${method} ${str(input.path, 80) || '/'}`,
    method,
    path: str(input.path, 300),
    query: cleanMap(input.query),
    pathParams: cleanMap(input.pathParams),
    headers: cleanMap(input.headers),
    body: typeof input.body === 'string' ? input.body.slice(0, 100 * 1024) : '',
    savedAt: new Date().toISOString(),
  };
  if (list.length >= MAX_REQUESTS) throw new Error(`Saved request limit reached (${MAX_REQUESTS})`);
  await safeSet(`user:${userId}:apireqs:${id}`, [...list, item]);
  return item;
}

async function deleteRequest(userId, id, reqId) {
  await findProfile(userId, id);
  const list = await getRequests(userId, id);
  await safeSet(`user:${userId}:apireqs:${id}`, list.filter((r) => r.id !== reqId));
}

function cleanMap(obj) {
  const out = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj).slice(0, 50)) {
    if (typeof k === 'string' && k && (typeof v === 'string' || typeof v === 'number')) out[k.slice(0, 100)] = String(v).slice(0, 2000);
  }
  return out;
}

// ---- Sending ----

function buildUrl(profile, input) {
  if (!profile.baseUrl) throw new Error('Set a base URL on this profile first');
  let path = str(input.path, 300) || '/';
  if (!path.startsWith('/')) path = '/' + path;
  path = path.replace(/\{([^}]+)\}/g, (_, name) => {
    const v = input.pathParams?.[name];
    if (v === undefined || v === '') throw new Error(`Missing path value: {${name}}`);
    return encodeURIComponent(String(v));
  });
  const url = new URL(profile.baseUrl + path);
  for (const [k, v] of Object.entries(cleanMap(input.query))) {
    if (v !== '') url.searchParams.set(k, v);
  }
  return url;
}

async function send(userId, profileId, input = {}) {
  const profile = await findProfile(userId, profileId);
  const method = String(input.method || 'GET').toUpperCase();
  if (!METHODS.includes(method)) throw new Error('Unsupported method');

  const quota = await planSvc.canUseTool(userId, 'apilab');
  if (!quota.allowed) throw new Error(`Daily request limit reached (${quota.used}/${quota.limit}). Upgrade for more.`);
  await planSvc.bumpUsage(userId, 'apilab');

  const url = buildUrl(profile, input);
  const headers = {};
  for (const [k, v] of Object.entries(cleanMap(input.headers))) {
    if (!BLOCKED_HEADERS.has(k.toLowerCase())) headers[k] = v;
  }
  const secret = profile.keyEnc ? decrypt(profile.keyEnc) : '';
  const maskedUrl = new URL(url.toString());
  if (secret) {
    if (profile.authType === 'bearer') headers.Authorization = `Bearer ${secret}`;
    else if (profile.authType === 'header') headers[profile.authName] = secret;
    else if (profile.authType === 'query') url.searchParams.set(profile.authName, secret);
    if (profile.authType === 'query') maskedUrl.searchParams.set(profile.authName, '***');
  }

  let body;
  if (!['GET', 'HEAD'].includes(method) && typeof input.body === 'string' && input.body.length) {
    if (input.body.length > 100 * 1024) throw new Error('Body too large (100KB max)');
    body = input.body;
    if (!Object.keys(headers).some((h) => h.toLowerCase() === 'content-type')) {
      try {
        JSON.parse(body);
        headers['Content-Type'] = 'application/json';
      } catch {
        /* plain text */
      }
    }
  }

  const r = await safeRequest(url.toString(), { method, headers, body, maxBytes: 200 * 1024, timeoutMs: 20000 });
  const shownUrl = maskedUrl.toString();
  await addHistory(userId, { ts: new Date().toISOString(), profile: profile.name, method, url: shownUrl, status: r.status, ms: r.ms });
  return {
    requestUrl: shownUrl,
    status: r.status,
    statusText: r.statusText,
    headers: r.headers,
    body: r.body,
    truncated: r.truncated,
    responseTimeMs: r.ms,
  };
}

async function addHistory(userId, entry) {
  const list = (await safeGet(`user:${userId}:apihist`)) || [];
  await safeSet(`user:${userId}:apihist`, [entry, ...list].slice(0, MAX_HISTORY));
}

async function getHistory(userId) {
  return (await safeGet(`user:${userId}:apihist`)) || [];
}

module.exports = {
  getProfiles,
  saveProfiles,
  findProfile,
  publicProfile,
  createProfile,
  updateProfile,
  deleteProfile,
  setDocs,
  getDocs,
  getRequests,
  saveRequest,
  deleteRequest,
  send,
  getHistory,
  parseOpenApi,
  buildUrl,
  publicProfile,
};
