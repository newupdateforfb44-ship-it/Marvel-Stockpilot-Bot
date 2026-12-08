// services/dnsService.js
const dns = require('dns').promises;
const { isPrivateIp } = require('./ssrfGuard');
const net = require('net');

async function lookup(host, type = 'A') {
  const t = (type || 'A').toUpperCase();
  if (typeof host !== 'string' || !host || host.length > 253) {
    throw new Error('Invalid host');
  }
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
  const records = await fn.call(dns, host);
  // block if it resolves to a private address (A and AAAA)
  if (t === 'A' || t === 'AAAA') {
    for (const r of records) if (isPrivateIp(r)) throw new Error('Resolves to private IP');
  }
  return { host, type: t, records };
}

module.exports = { lookup };
