// services/safeHttp.js — outbound HTTP that can't be tricked into hitting
// internal addresses. The connection is pinned to the IP we validated.
const http = require('http');
const https = require('https');
const { resolveSafe } = require('./ssrfGuard');

const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_MAX_BYTES = 200 * 1024;

async function safeRequest(
  input,
  { method = 'GET', headers = {}, body, timeoutMs = DEFAULT_TIMEOUT_MS, maxBytes = DEFAULT_MAX_BYTES } = {}
) {
  const { url, address, family } = await resolveSafe(input);
  const lib = url.protocol === 'https:' ? https : http;
  const start = Date.now();

  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ''), // used for SNI / Host header
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: url.pathname + url.search,
        method,
        headers: { 'User-Agent': 'StackPilot/1.0', ...headers },
        // Pin to the validated address instead of letting Node re-resolve DNS
        lookup: (hostname, opts, cb) => {
          if (opts && opts.all) cb(null, [{ address, family }]);
          else cb(null, address, family);
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        let size = 0;
        let truncated = false;
        res.on('data', (c) => {
          if (truncated) return;
          size += c.length;
          if (size > maxBytes) {
            truncated = true;
            chunks.push(c.subarray(0, c.length - (size - maxBytes)));
            res.destroy();
          } else {
            chunks.push(c);
          }
        });
        const finish = () =>
          resolve({
            status: res.statusCode,
            statusText: res.statusMessage || '',
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
            truncated,
            ms: Date.now() - start,
          });
        res.on('end', finish);
        res.on('close', () => truncated && finish());
        res.on('error', reject);
      }
    );
    req.on('timeout', () => req.destroy(new Error('Request timed out')));
    req.on('error', (e) => reject(new Error(e.message || 'Request failed')));
    if (body && method !== 'GET' && method !== 'HEAD') req.write(body);
    req.end();
  });
}

module.exports = { safeRequest };
