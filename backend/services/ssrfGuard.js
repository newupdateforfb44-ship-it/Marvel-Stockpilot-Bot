// services/ssrfGuard.js — block private/internal destinations
const dns = require('dns').promises;
const net = require('net');

const BLOCKED_HOSTS = ['localhost', '127.0.0.1', '0.0.0.0', '::1', '::'];

function isPrivateIPv4(ip) {
  const [a, b, c] = ip.split('.').map(Number);
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast + reserved
  return false;
}

function isPrivateIp(ip) {
  if (!ip) return true;
  ip = String(ip).replace(/^\[|\]$/g, '');
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === '::1' || l === '::') return true;
    // IPv4-mapped (::ffff:a.b.c.d or ::ffff:7f00:1) — judge by the embedded v4
    const mapped = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIPv4(mapped[1]);
    if (l.startsWith('::ffff:')) return true; // hex form: block, don't bother parsing
    if (l.startsWith('fe8') || l.startsWith('fe9') || l.startsWith('fea') || l.startsWith('feb')) return true; // fe80::/10
    if (l.startsWith('fc') || l.startsWith('fd')) return true; // unique local
    if (l.startsWith('ff')) return true; // multicast
    return false;
  }
  return true; // not an IP at all -> fail closed
}

// Validate AND resolve once. Callers must connect to the returned address
// (not re-resolve the hostname) — otherwise DNS rebinding can swap in a
// private IP between the check and the connection.
async function resolveSafe(input) {
  let u;
  try {
    u = new URL(input);
  } catch {
    throw new Error('Invalid URL');
  }
  if (!['http:', 'https:'].includes(u.protocol)) {
    throw new Error('Only http/https allowed');
  }
  if (u.username || u.password) throw new Error('Credentials in URL not allowed');
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (BLOCKED_HOSTS.includes(host)) throw new Error('Blocked host');

  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Blocked IP');
    return { url: u, address: host, family: net.isIP(host) };
  }
  let addrs;
  try {
    addrs = await dns.lookup(host, { all: true });
  } catch {
    throw new Error('DNS lookup failed');
  }
  if (!addrs.length) throw new Error('DNS lookup failed');
  for (const a of addrs) {
    if (isPrivateIp(a.address)) throw new Error('Resolves to private IP');
  }
  return { url: u, address: addrs[0].address, family: addrs[0].family };
}

async function validateUrl(input) {
  return (await resolveSafe(input)).url;
}

module.exports = { validateUrl, resolveSafe, isPrivateIp };
