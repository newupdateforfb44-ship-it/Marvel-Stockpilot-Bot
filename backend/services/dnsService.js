// services/dnsService.js
const dns = require('dns').promises;
const { isPrivateIp } = require('./ssrfGuard');
const net = require('net');

async function lookup(host, type = 'A') {
  const t = (type || 'A').toUpperCase();
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Private IP blocked');
    return { host, type: t, records: [host] };
  }
  const fn = {
    A: dns.resolve4,
    AAAA: dns.resolve6,
    MX: dns.resolveMx,
    TXT: dns.resolveTxt,
    NS: dns.resolveNs,
    CNAME: dns.resolveCname,
  }[t];
  if (!fn) throw new Error('Unsupported DNS record type');
  const records = await fn(host);
  // block if resolves to private
  if (t === 'A') {
    for (const r of records) if (isPrivateIp(r)) throw new Error('Resolves to private IP');
  }
  return { host, type: t, records };
}

module.exports = { lookup };
