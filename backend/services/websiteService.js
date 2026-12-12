// services/websiteService.js — safe outbound HTTP for website tools
const { safeRequest } = require('./safeHttp');

async function httpStatus(url) {
  const r = await safeRequest(url, { maxBytes: 1 });
  return { status: r.status, statusText: r.statusText, responseTimeMs: r.ms };
}

async function headers(url) {
  const r = await safeRequest(url, { maxBytes: 1 });
  return { status: r.status, headers: r.headers, responseTimeMs: r.ms };
}

async function robotsTxt(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new Error('Invalid URL');
  }
  u.pathname = '/robots.txt';
  u.search = '';
  const r = await safeRequest(u.toString(), { maxBytes: 50000 });
  return { status: r.status, body: r.body };
}

const MAX_PAGE_BYTES = 1024 * 1024;
const REDIRECTS = [301, 302, 303, 307, 308];

const decodeEntities = (s) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

// Fetch a page's HTML (follows up to 3 redirects, each hop SSRF-checked),
// plus its title, visible text and links.
async function fetchPage(url) {
  let current = url;
  let r;
  for (let hop = 0; hop <= 3; hop++) {
    r = await safeRequest(current, {
      headers: { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
      maxBytes: MAX_PAGE_BYTES,
      timeoutMs: 15000,
    });
    const loc = r.headers.location;
    if (REDIRECTS.includes(r.status) && loc) {
      current = new URL(loc, current).toString();
      continue;
    }
    break;
  }
  const html = r.body;
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const text = decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();

  const links = [];
  const seen = new Set();
  const linkRe = /<a\s[^>]*href\s*=\s*["']([^"']+)["']/gi;
  let m;
  while ((m = linkRe.exec(html)) && links.length < 200) {
    let abs;
    try {
      abs = new URL(decodeEntities(m[1]), current).toString();
    } catch {
      continue;
    }
    if (!/^https?:/.test(abs) || seen.has(abs)) continue;
    seen.add(abs);
    links.push(abs);
  }

  return {
    finalUrl: current,
    status: r.status,
    statusText: r.statusText,
    contentType: r.headers['content-type'] || '',
    title: titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : '',
    html,
    text: text.slice(0, 20000),
    links,
    truncated: r.truncated,
    responseTimeMs: r.ms,
  };
}

module.exports = { httpStatus, headers, robotsTxt, fetchPage };
