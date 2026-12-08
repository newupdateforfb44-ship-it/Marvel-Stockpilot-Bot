// services/ssrfGuard.js — block private/internal destinations
const dns = require('dns').promises;
const net = require('net');

const BLOCKED_HOSTS = ['localhost', '127.0.0.1', '0.0.0.0', '::1'];

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    if (ip === '::1') return true;
    if (ip.toLowerCase().startsWith('fe80')) return true;
    if (ip.toLowerCase().startsWith('fc') || ip.toLowerCase().startsWith('fd')) return true;
    return false;
  }
  return true;
}

async function validateUrl(input) {
  let u;
  try {
    u = new URL(input);
  } catch {
    throw new Error('Invalid URL');
  }
  if (!['http:', 'https:'].includes(u.protocol)) {
    throw new Error('Only http/https allowed');
  }
  const host = u.hostname.toLowerCase();
  if (BLOCKED_HOSTS.includes(host)) throw new Error('Blocked host');
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Blocked IP');
    return u;
  }
  let addrs;
  try {
    addrs = await dns.lookup(host, { all: true });
  } catch {
    throw new Error('DNS lookup failed');
  }
  for (const a of addrs) {
    if (isPrivateIp(a.address)) throw new Error('Resolves to private IP');
  }
  return u;
}

module.exports = { validateUrl, isPrivateIp };
