// services/toolRegistry.js — single source of truth for tools
const TOOLS = [
  // Website lookup
  { id: 'http-status', name: 'HTTP Status Checker', category: 'website', icon: '📡', desc: 'Check HTTP status code of a URL' },
  { id: 'dns-lookup', name: 'DNS Lookup', category: 'website', icon: '🌐', desc: 'Resolve DNS records for a domain' },
  { id: 'headers-checker', name: 'HTTP Headers', category: 'website', icon: '📋', desc: 'Inspect response headers' },
  { id: 'ssl-info', name: 'SSL Certificate Info', category: 'website', icon: '🔒', desc: 'Certificate details and expiry' },
  { id: 'robots-txt', name: 'Robots.txt Viewer', category: 'website', icon: '🤖', desc: 'Fetch robots.txt' },

  // Code utilities
  { id: 'json-format', name: 'JSON Formatter', category: 'code', icon: '{}', desc: 'Pretty-print and validate JSON' },
  { id: 'json-minify', name: 'JSON Minifier', category: 'code', icon: '⇲', desc: 'Compress JSON' },
  { id: 'base64', name: 'Base64 Encode/Decode', category: 'code', icon: '🔤', desc: 'Base64 both ways' },
  { id: 'url-encode', name: 'URL Encode/Decode', category: 'code', icon: '🔗', desc: 'URL encoding' },
  { id: 'html-escape', name: 'HTML Escape/Unescape', category: 'code', icon: '<>', desc: 'Escape HTML entities' },
  { id: 'hash', name: 'Hash Generator', category: 'code', icon: '#', desc: 'SHA-256 etc' },
  { id: 'uuid', name: 'UUID Generator', category: 'code', icon: '🆔', desc: 'Generate UUIDs' },
  { id: 'timestamp', name: 'Timestamp Converter', category: 'code', icon: '⏱', desc: 'Unix ↔ human' },
  { id: 'jwt-decode', name: 'JWT Decoder', category: 'code', icon: '🔑', desc: 'Inspect JWT (no verify)' },
];

const byCategory = () => {
  const out = {};
  for (const t of TOOLS) {
    if (!out[t.category]) out[t.category] = [];
    out[t.category].push(t);
  }
  return out;
};

const get = (id) => TOOLS.find((t) => t.id === id) || null;

module.exports = { TOOLS, byCategory, get };
