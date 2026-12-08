// services/websiteService.js — safe outbound HTTP for website tools
const { validateUrl } = require('./ssrfGuard');

const TIMEOUT_MS = 10000;

async function safeFetch(url, { method = 'GET' } = {}) {
  const parsed = await validateUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const start = Date.now();
  try {
    const res = await fetch(parsed.toString(), {
      method,
      redirect: 'manual',
      signal: controller.signal,
      headers: { 'User-Agent': 'StackPilot/1.0' },
    });
    return { res, ms: Date.now() - start };
  } finally {
    clearTimeout(timer);
  }
}

async function httpStatus(url) {
  const { res, ms } = await safeFetch(url);
  return {
    status: res.status,
    statusText: res.statusText,
    responseTimeMs: ms,
  };
}

async function headers(url) {
  const { res, ms } = await safeFetch(url);
  const out = {};
  res.headers.forEach((v, k) => (out[k] = v));
  return { status: res.status, headers: out, responseTimeMs: ms };
}

async function robotsTxt(url) {
  const u = new URL(url);
  u.pathname = '/robots.txt';
  u.search = '';
  const { res } = await safeFetch(u.toString());
  const body = await res.text();
  return { status: res.status, body: body.slice(0, 50000) };
}

module.exports = { httpStatus, headers, robotsTxt };
