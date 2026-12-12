// services/toolRegistry.js — single source of truth for tools
const TOOLS = [
  // Website lookup
  { id: 'http-status', name: 'HTTP Status Checker', category: 'website', icon: '📡', desc: 'Check HTTP status code of a URL' },
  { id: 'dns-lookup', name: 'DNS Lookup', category: 'website', icon: '🌐', desc: 'Resolve DNS records for a domain' },
  { id: 'headers-checker', name: 'HTTP Headers', category: 'website', icon: '📋', desc: 'Inspect response headers' },
  { id: 'page-fetch', name: 'Page HTML Fetcher', category: 'website', icon: '📄', desc: 'Get the HTML, title, text and links of any page' },
  { id: 'robots-txt', name: 'Robots.txt Viewer', category: 'website', icon: '🤖', desc: 'Fetch robots.txt' },

  // Website checks
  { id: 'redirect-tracer', name: 'Redirect Tracer', category: 'website', icon: '↪', desc: 'Follow every redirect hop and see where a link ends up' },
  { id: 'security-headers', name: 'Security Headers', category: 'website', icon: '🛡', desc: 'Audit HSTS, CSP and other headers, and spot leaked server info' },
  { id: 'ssl-check', name: 'SSL Certificate', category: 'website', icon: '🔒', desc: 'Check a domain\'s certificate: expiry, issuer, trust' },

  // Website checks (added)
  { id: 'seo-check', name: 'SEO Check', category: 'website', icon: '🔍', desc: 'Title, description, headings, alt text and social tags' },
  { id: 'sitemap-check', name: 'Sitemap Checker', category: 'website', icon: '🗺', desc: 'Find sitemap.xml and check a sample of its links for breakage' },

  // Hosting
  { id: 'deploy-advisor', name: 'Deploy Advisor', category: 'hosting', icon: '🧭', desc: 'Upload a ZIP: scan it, pick a host, get the env variables, steps and config files' },
  { id: 'dns-propagation', name: 'DNS Propagation', category: 'hosting', icon: '🌍', desc: 'Ask three public resolvers the same question: did your DNS change spread?' },
  { id: 'deploy-files', name: 'Deploy Files', category: 'hosting', icon: '📦', desc: 'Make a Dockerfile, Procfile, .gitignore and .env.example' },

  // Creating
  { id: 'slug-case', name: 'Slug & Case', category: 'create', icon: 'Aa', desc: 'Turn text into URL slugs, camelCase, snake_case and more' },
  { id: 'palette', name: 'Colour Palette', category: 'create', icon: '🎨', desc: 'Shades and matching colours from one hex colour' },
  { id: 'meta-gen', name: 'Meta Tag Generator', category: 'create', icon: '🏷', desc: 'Title, description and social preview tags for a page' },
  { id: 'robots-sitemap', name: 'Robots & Sitemap', category: 'create', icon: '🤖', desc: 'Create robots.txt and sitemap.xml' },
  { id: 'test-data', name: 'Test Data', category: 'create', icon: '🧪', desc: 'Generate sample rows (JSON or CSV) for testing' },

  // Coding helpers
  { id: 'regex-tester', name: 'Regex Tester', category: 'code', icon: '.*', desc: 'Test patterns, see matches and capture groups' },
  { id: 'text-diff', name: 'Text Diff', category: 'code', icon: '±', desc: 'Compare two texts line by line' },
  { id: 'cron-explainer', name: 'Cron Explainer', category: 'code', icon: '⏰', desc: 'Explain a cron expression and show its next runs' },
  { id: 'csv-json', name: 'CSV ↔ JSON', category: 'code', icon: '⇆', desc: 'Convert CSV to JSON and back' },

  // Security and keys
  { id: 'totp', name: 'Two-Factor Code', category: 'security', icon: '🔢', desc: 'Get 6-digit codes from a TOTP secret (not stored)' },
  { id: 'password-gen', name: 'Password Generator', category: 'security', icon: '🔐', desc: 'Strong random passwords, made on your device' },

  // Troubleshooting
  { id: 'status-codes', name: 'HTTP Status Codes', category: 'fix', icon: '❔', desc: 'What a status code means and how to fix it' },
  { id: 'log-scanner', name: 'Log Scanner', category: 'fix', icon: '🔎', desc: 'Find errors, repeated messages and stack traces in a log' },
  { id: 'contrast-checker', name: 'Contrast Checker', category: 'fix', icon: '◐', desc: 'Check text and background colours for readability (WCAG)' },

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
