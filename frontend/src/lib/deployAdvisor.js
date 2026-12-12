// lib/deployAdvisor.js — small pure helpers for the Deploy Advisor page.
// Everything here runs in the browser; typed values never leave the device.

/** Make a random value locally. formats: hex32 | b64-32 | uuid | password */
export function makeValue(format, cryptoObj = globalThis.crypto) {
  const bytes = (n) => cryptoObj.getRandomValues(new Uint8Array(n));
  if (format === 'hex32') return Array.from(bytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
  if (format === 'b64-32') {
    let s = '';
    for (const b of bytes(32)) s += String.fromCharCode(b);
    return btoa(s);
  }
  if (format === 'uuid') return cryptoObj.randomUUID();
  if (format === 'password') {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    // rejection sampling so every character is equally likely
    const limit = 256 - (256 % chars.length);
    let out = '';
    while (out.length < 24) for (const b of bytes(32)) if (b < limit && out.length < 24) out += chars[b % chars.length];
    return out;
  }
  return '';
}

export const FORMAT_LABEL = { hex32: 'Generate (hex)', 'b64-32': 'Generate (base64)', uuid: 'Generate (UUID)', password: 'Generate password' };

const needsQuotes = (v) => /[\s#"'\\$`]/.test(v) || v === '';
const dq = (v) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
const sq = (v) => `'${v.replace(/'/g, `'\\''`)}'`; // shell single-quote

/** Variables that have a value typed in, as [name, value] pairs. */
export function filled(vars, values) {
  return vars.filter((v) => (values[v.name] ?? '').trim() !== '').map((v) => [v.name, values[v.name].trim()]);
}

/** Output in the format a host accepts. envFormat: dotenv | fly | heroku | none */
export function buildEnvOutput(vars, values, envFormat = 'dotenv') {
  const pairs = filled(vars, values);
  if (!pairs.length) return '';
  if (envFormat === 'fly') return `fly secrets set ${pairs.map(([k, v]) => `${k}=${sq(v)}`).join(' ')}`;
  if (envFormat === 'heroku') return `heroku config:set ${pairs.map(([k, v]) => `${k}=${sq(v)}`).join(' ')}`;
  return pairs.map(([k, v]) => `${k}=${needsQuotes(v) ? dq(v) : v}`).join('\n');
}

export function missingRequired(vars, values) {
  return vars.filter((v) => v.required && (values[v.name] ?? '').trim() === '').map((v) => v.name);
}

/** Find a host from what the user typed ("heroku", "I want to use namecheap", "DigitalOcean"). */
export function matchHost(input, hosts) {
  const t = String(input || '').toLowerCase().replace(/[^a-z0-9. ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  let best = null;
  let bestScore = 0;
  for (const h of hosts) {
    const names = [h.name.toLowerCase(), h.id, ...(h.aliases || [])];
    for (const n of names) {
      let score = 0;
      if (t === n) score = 100 + n.length;
      else if (n.length >= 3 && (` ${t} `).includes(` ${n} `)) score = 50 + n.length;
      else if (t.length >= 3 && n.startsWith(t)) score = 20 + t.length;
      else if (t.length >= 4 && n.includes(t)) score = 10 + t.length;
      if (score > bestScore) { best = h; bestScore = score; }
    }
  }
  return best;
}

export const VERDICT = {
  great: { label: 'Great fit', mark: '✓', color: '#3fb950' },
  ok: { label: 'Works, with notes', mark: '~', color: '#d29922' },
  partial: { label: 'Only part fits', mark: '◐', color: '#db6d28' },
  no: { label: 'Not suitable', mark: '✕', color: '#f85149' },
};
