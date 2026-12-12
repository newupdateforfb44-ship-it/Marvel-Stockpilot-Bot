// services/siteCheckService.js — website checks: redirect chain, security
// headers audit, TLS certificate. All outbound calls go through the SSRF guard.
const tls = require('tls');
const { safeRequest } = require('./safeHttp');
const { resolveSafe } = require('./ssrfGuard');

const REDIRECTS = [301, 302, 303, 307, 308];

async function traceRedirects(url) {
  let current = url;
  const hops = [];
  for (let i = 0; i < 10; i++) {
    const r = await safeRequest(current, { maxBytes: 1, timeoutMs: 10000 });
    hops.push({ url: current, status: r.status, ms: r.ms });
    const loc = r.headers.location;
    if (!REDIRECTS.includes(r.status) || !loc) break;
    current = new URL(loc, current).toString();
  }
  const last = hops[hops.length - 1];
  return {
    hops,
    finalUrl: last.url,
    finalStatus: last.status,
    tooMany: hops.length >= 10 && REDIRECTS.includes(last.status),
    httpsOnly: hops.every((h) => h.url.startsWith('https://')),
  };
}

const HEADER_CHECKS = [
  { name: 'strict-transport-security', label: 'HSTS', why: 'Forces HTTPS for returning visitors.' },
  { name: 'content-security-policy', label: 'Content-Security-Policy', why: 'Limits where scripts and styles can load from. Blocks many XSS attacks.' },
  { name: 'x-content-type-options', label: 'X-Content-Type-Options', why: 'Should be "nosniff". Stops browsers guessing file types.', expect: /nosniff/i },
  { name: 'x-frame-options', label: 'Clickjacking protection', why: 'X-Frame-Options or CSP frame-ancestors stops other sites framing your pages.', alt: 'content-security-policy', altExpect: /frame-ancestors/i },
  { name: 'referrer-policy', label: 'Referrer-Policy', why: 'Controls how much URL info is sent to other sites.' },
  { name: 'permissions-policy', label: 'Permissions-Policy', why: 'Turns off camera, mic and location for pages that don\'t need them.' },
];

async function securityHeaders(url) {
  const r = await safeRequest(url, { maxBytes: 1, timeoutMs: 10000 });
  const h = r.headers;
  const checks = HEADER_CHECKS.map((c) => {
    let value = h[c.name];
    let present = !!value && (!c.expect || c.expect.test(value));
    if (!present && c.alt && h[c.alt] && (!c.altExpect || c.altExpect.test(h[c.alt]))) {
      present = true;
      value = `via ${c.alt}`;
    }
    return { label: c.label, present, value: value || '', advice: present ? '' : c.why };
  });
  const leaks = ['server', 'x-powered-by'].filter((k) => h[k]).map((k) => `${k}: ${h[k]}`);
  const passed = checks.filter((c) => c.present).length;
  return {
    finalStatus: r.status,
    score: `${passed}/${checks.length}`,
    checks,
    leaks,
    leakAdvice: leaks.length ? 'Remove or hide these headers so attackers learn less about your stack.' : '',
  };
}

const HOST_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

async function sslCertificate(host) {
  const h = String(host || '').trim().toLowerCase();
  if (!HOST_RE.test(h)) throw new Error('Enter a domain like example.com (no https:// and no port)');
  const { address } = await resolveSafe(`https://${h}/`);
  return new Promise((resolve, reject) => {
    const sock = tls.connect(
      { host: address, port: 443, servername: h, rejectUnauthorized: false, timeout: 10000 },
      () => {
        const c = sock.getPeerCertificate();
        const authorized = sock.authorized;
        const authError = sock.authorizationError ? String(sock.authorizationError) : null;
        const protocol = sock.getProtocol();
        sock.end();
        if (!c || !c.valid_to) return reject(new Error('No certificate returned'));
        const validTo = new Date(c.valid_to);
        const daysLeft = Math.floor((validTo - Date.now()) / 86400000);
        resolve({
          host: h,
          issuer: c.issuer?.O || c.issuer?.CN || '',
          subject: c.subject?.CN || '',
          validFrom: new Date(c.valid_from).toISOString(),
          validTo: validTo.toISOString(),
          daysLeft,
          expired: daysLeft < 0,
          trusted: authorized,
          trustError: authError,
          protocol,
        });
      }
    );
    sock.on('timeout', () => {
      sock.destroy();
      reject(new Error('Connection timed out'));
    });
    sock.on('error', (e) => reject(new Error(e.message)));
  });
}

module.exports = { traceRedirects, securityHeaders, sslCertificate };

// ---- SEO basics: title, description, social tags, headings, alt text ----
const websiteService = require('./websiteService');

async function seoAudit(url) {
  const p = await websiteService.fetchPage(url);
  const html = p.html;
  const meta = (name) => {
    const re = new RegExp(`<meta[^>]+(?:name|property)\\s*=\\s*["']${name}["'][^>]*content\\s*=\\s*["']([^"']*)["']`, 'i');
    const re2 = new RegExp(`<meta[^>]+content\\s*=\\s*["']([^"']*)["'][^>]*(?:name|property)\\s*=\\s*["']${name}["']`, 'i');
    const m = html.match(re) || html.match(re2);
    return m ? m[1].trim() : '';
  };
  const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  const noAlt = imgs.filter((i) => !/\balt\s*=/i.test(i)).length;
  const canonical = /<link[^>]+rel\s*=\s*["']canonical["']/i.test(html);
  const lang = /<html[^>]+lang\s*=/i.test(html);
  const viewport = /<meta[^>]+name\s*=\s*["']viewport["']/i.test(html);
  const description = meta('description');
  const checks = [
    { label: 'Title', ok: p.title.length >= 10 && p.title.length <= 60, value: `${p.title.length} chars`, advice: p.title ? 'Keep titles between 10 and 60 characters.' : 'Add a <title> tag.' },
    { label: 'Meta description', ok: description.length >= 50 && description.length <= 160, value: `${description.length} chars`, advice: description ? 'Keep it between 50 and 160 characters.' : 'Add a meta description.' },
    { label: 'One H1 heading', ok: h1Count === 1, value: `${h1Count} found`, advice: 'Use exactly one <h1> per page.' },
    { label: 'Image alt text', ok: noAlt === 0, value: `${noAlt} of ${imgs.length} missing alt`, advice: 'Give every image an alt attribute (use "" for decorative ones).' },
    { label: 'Canonical link', ok: canonical, value: canonical ? 'present' : 'missing', advice: 'Add <link rel="canonical"> to avoid duplicate-content issues.' },
    { label: 'Language attribute', ok: lang, value: lang ? 'present' : 'missing', advice: 'Set <html lang="en"> (or your language).' },
    { label: 'Mobile viewport', ok: viewport, value: viewport ? 'present' : 'missing', advice: 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.' },
    { label: 'Open Graph title', ok: !!meta('og:title'), value: meta('og:title') || 'missing', advice: 'Needed for nice link previews in Telegram and social apps.' },
    { label: 'Open Graph image', ok: !!meta('og:image'), value: meta('og:image') ? 'present' : 'missing', advice: 'Add og:image so shared links show a picture.' },
  ];
  return { finalUrl: p.finalUrl, score: `${checks.filter((c) => c.ok).length}/${checks.length}`, checks };
}

// ---- Sitemap: find /sitemap.xml, count URLs, check a sample for broken links ----
async function sitemapCheck(url, sample = 20) {
  const origin = new URL(url).origin;
  const r = await safeRequest(origin + '/sitemap.xml', { maxBytes: 2 * 1024 * 1024, timeoutMs: 15000 });
  if (r.status >= 400) return { found: false, status: r.status, message: 'No /sitemap.xml at the site root. Create one (see the Robots & Sitemap tool).' };
  const locs = [...r.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
  const isIndex = /<sitemapindex/i.test(r.body);
  const checked = [];
  for (const u of locs.slice(0, sample)) {
    try {
      const s = await safeRequest(u, { maxBytes: 1, timeoutMs: 8000 });
      checked.push({ url: u, status: s.status });
    } catch (e) {
      checked.push({ url: u, status: 0, error: e.message });
    }
  }
  return {
    found: true,
    isIndex,
    urlCount: locs.length,
    checkedCount: checked.length,
    broken: checked.filter((c) => c.status >= 400 || c.status === 0),
    message: isIndex ? 'This is a sitemap index: it links to other sitemaps, which are not checked here.' : '',
  };
}

// ---- DNS propagation: ask several public resolvers the same question ----
const dns = require('dns');
const RESOLVERS = { Cloudflare: '1.1.1.1', Google: '8.8.8.8', Quad9: '9.9.9.9' };
const RECORD_TYPES = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME'];

async function dnsPropagation(host, type = 'A') {
  const h = String(host || '').trim().toLowerCase();
  if (!HOST_RE.test(h)) throw new Error('Enter a domain like example.com');
  const t = String(type || 'A').toUpperCase();
  if (!RECORD_TYPES.includes(t)) throw new Error('Unsupported record type');
  const entries = await Promise.all(
    Object.entries(RESOLVERS).map(async ([name, ip]) => {
      const resolver = new dns.promises.Resolver();
      resolver.setServers([ip]);
      try {
        const values = await resolver.resolve(h, t);
        const flat = values.map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v))).sort();
        return { resolver: name, ip, values: flat };
      } catch (e) {
        return { resolver: name, ip, values: [], error: e.code === 'ENODATA' || e.code === 'ENOTFOUND' ? 'no record' : e.code || 'lookup failed' };
      }
    })
  );
  const sets = new Set(entries.map((e) => e.values.join('|')));
  return { host: h, type: t, agree: sets.size === 1, results: entries };
}

module.exports.seoAudit = seoAudit;
module.exports.sitemapCheck = sitemapCheck;
module.exports.dnsPropagation = dnsPropagation;
