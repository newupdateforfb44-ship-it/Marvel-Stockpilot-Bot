// lib/parseEnv.js — parse the text of a .env file into key/value pairs.
// Supports: comments, blank lines, `export KEY=v`, "double" / 'single' quotes
// (with \n \" \\ escapes in double quotes), inline `# comments` after unquoted
// values. Later duplicates win. Invalid lines are reported, never thrown on.
const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function parseEnv(text) {
  const vars = new Map();
  const skipped = [];
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');

  lines.forEach((raw, idx) => {
    let line = raw.trim();
    if (!line || line.startsWith('#')) return;
    if (line.startsWith('export ')) line = line.slice(7).trim();
    const eq = line.indexOf('=');
    if (eq < 1) {
      skipped.push(idx + 1);
      return;
    }
    const key = line.slice(0, eq).trim();
    if (!KEY_RE.test(key)) {
      skipped.push(idx + 1);
      return;
    }
    let value = line.slice(eq + 1).trim();

    const q = value[0];
    if (q === '"' || q === "'") {
      let end = -1;
      for (let i = 1; i < value.length; i++) {
        if (q === '"' && value[i] === '\\') { i++; continue; }
        if (value[i] === q) { end = i; break; }
      }
      const inner = end === -1 ? value.slice(1) : value.slice(1, end);
      value = q === '"'
        ? inner.replace(/\\(n|r|t|"|\\)/g, (_, c) => ({ n: '\n', r: '\r', t: '\t', '"': '"', '\\': '\\' }[c]))
        : inner;
    } else {
      const hash = value.search(/\s#/);
      if (hash !== -1) value = value.slice(0, hash).trim();
    }
    vars.set(key, value);
  });

  return { vars: [...vars].map(([key, value]) => ({ key, value })), skipped };
}
