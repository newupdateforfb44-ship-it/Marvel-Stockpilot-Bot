// services/deployGuide/fixer.js — turns scan findings into safe, automatic edits of the ZIP.
//
// Only mechanical, low-risk changes are automated. Anything that needs judgment
// (rotating a leaked key, rewriting a localhost URL) stays a warning for the user.
// Every fix is a pure function over an in-memory file map: path -> Buffer.
const path = require('path').posix;
const { ENV_FILE, ENV_EXAMPLE, isIgnored, TEST_PATH, SAMPLE_PATH } = require('./scanner');

const JUNK_SEG = new Set(['node_modules', '.git', '__pycache__', 'venv', '.venv', '.pytest_cache', '.mypy_cache']);
const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const baseOf = (p) => p.slice(p.lastIndexOf('/') + 1);
const join = (d, f) => (d ? `${d}/${f}` : f);

function isJunk(p) {
  const parts = p.split('/');
  const base = parts[parts.length - 1];
  return parts.slice(0, -1).some((s) => JUNK_SEG.has(s)) || /\.pyc$/.test(base) || base === '.DS_Store' || base === 'Thumbs.db' || /^npm-debug\.log/.test(base);
}
const isRealEnv = (p) => ENV_FILE.test(p) && !ENV_EXAMPLE.test(p) && !isIgnored(p);

function editJson(map, p, fn) {
  const raw = map.get(p).toString('utf8');
  const m = raw.match(/^([ \t]+)"/m);
  const obj = JSON.parse(raw);
  fn(obj);
  map.set(p, Buffer.from(JSON.stringify(obj, null, m ? m[1] : 2) + (raw.endsWith('\n') ? '\n' : '')));
}

function envExampleText(comp) {
  const lines = [`# Environment variables for ${comp.name}.`, '# Copy to .env for local use. Real values go in your host\'s Environment settings, never in Git.', ''];
  for (const e of comp.env) {
    lines.push(`# ${e.title}${e.required ? ' (required)' : ' (optional)'}${e.buildTime ? ' [build-time]' : ''}`);
    if (e.how) lines.push(`# ${e.how.replace(/\s+/g, ' ').slice(0, 160)}${e.how.length > 160 ? '...' : ''}`);
    lines.push(`${e.name}=${e.secret ? '' : (e.suggested || '')}`, '');
  }
  return lines.join('\n');
}

const NODE_HEALTH_CJS = `// Tiny web port so hosts that require one (Render/Koyeb free web services) keep this bot alive.
// It only starts when the host provides PORT, so local runs are unaffected.
const http = require('http');
const port = process.env.PORT;
if (port) {
  http
    .createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
    })
    .listen(port, '0.0.0.0');
}
`;
const NODE_HEALTH_ESM = NODE_HEALTH_CJS.replace("const http = require('http');", "import http from 'http';");
const PY_HEALTH = `# Tiny web port so hosts that require one (Render/Koyeb free web services) keep this bot alive.
# It only starts when the host provides PORT, so local runs are unaffected.
import os
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer


class _Health(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/plain")
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *args):
        pass


if os.environ.get("PORT"):
    threading.Thread(
        target=lambda: HTTPServer(("0.0.0.0", int(os.environ["PORT"])), _Health).serve_forever(),
        daemon=True,
    ).start()
`;

function nodeFiles(entries, comp) {
  return entries.filter((e) => e.data && /\.(js|mjs|cjs)$/.test(e.path) && (comp.dir ? e.path.startsWith(comp.dir + '/') : true) && !isIgnored(e.path) && !TEST_PATH.test(e.path) && !SAMPLE_PATH.test(e.path));
}

/** Placement of a generated host file inside the project, or null when it only applies on the server. */
function placeHostFile(f, scan) {
  if (f.name.startsWith('/') || /on the server/i.test(f.where || '')) return null;
  const w = f.where || '';
  let dir = '';
  if (/^(repo root|project root|application root|)$/i.test(w)) dir = '';
  else if (/next to index\.html/i.test(w)) dir = (scan.components.find((c) => c.shape === 'static') || { dir: '' }).dir;
  else if (scan.components.some((c) => c.dir === w)) dir = w;
  else return null;
  return join(dir, f.name);
}

/**
 * Build the list of fixes that apply to this project.
 * entries: [{path (prefix-stripped), data: Buffer|null}]
 * Returns [{ id, title, detail, default, recommendedFor?, needsHost?, count, run(map, ctx) -> string[] }]
 */
function buildFixes(entries, scan) {
  const fixes = [];
  const warnOf = (id, compId) => scan.warnings.filter((w) => w.id === id && (!compId || w.component === compId));
  const hasEntry = (p) => entries.some((e) => e.path === p);

  // 1. junk
  const junk = entries.filter((e) => isJunk(e.path));
  if (junk.length) {
    fixes.push({
      id: 'remove-junk', title: 'Remove node_modules, venv, __pycache__ and other junk', default: true, count: junk.length,
      detail: `${junk.length} file(s) the host recreates itself. Makes the ZIP much smaller.`,
      run(map) { let n = 0; for (const k of [...map.keys()]) if (isJunk(k)) { map.delete(k); n++; } return [`removed ${n} junk file(s)`]; },
    });
  }

  // 2. real .env files
  const envs = entries.filter((e) => isRealEnv(e.path));
  if (envs.length) {
    fixes.push({
      id: 'remove-env', title: 'Remove real .env files', default: true, count: envs.length,
      detail: `Deletes ${envs.map((e) => e.path).join(', ')} from the ZIP. Hosts never read them, and they hold secrets. (Your original file is untouched. If it was ever shared, rotate those keys.)`,
      run(map) { const gone = []; for (const k of [...map.keys()]) if (isRealEnv(k)) { map.delete(k); gone.push(k); } return gone.map((k) => `removed ${k}`); },
    });
  }

  // 3. .env.example for parts that read variables
  const needExample = scan.components.filter((c) => c.env.length && !entries.some((e) => ENV_EXAMPLE.test(e.path) && (dirOf(e.path) === c.dir || dirOf(e.path) === '')));
  if (needExample.length) {
    fixes.push({
      id: 'env-example', title: 'Add .env.example (names + where to get each value)', default: true, count: needExample.length,
      detail: `Creates a documented .env.example in: ${needExample.map((c) => c.dir || 'project root').join(', ')}. Contains names only, no secrets.`,
      run(map) { const out = []; for (const c of needExample) { const p = join(c.dir, '.env.example'); map.set(p, Buffer.from(envExampleText(c))); out.push(`added ${p}`); } return out; },
    });
  }

  // 4. .gitignore
  const needIgnore = ['.env', 'node_modules/'];
  const gi = entries.find((e) => e.path === '.gitignore');
  const giText = gi && gi.data ? gi.data.toString('utf8') : '';
  const giMissing = gi ? needIgnore.filter((l) => !new RegExp(`^/?${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm').test(giText)) : needIgnore;
  const usesNode = scan.components.some((c) => c.lang === 'node');
  const usesPy = scan.components.some((c) => c.lang === 'python');
  if (!gi || (gi.data && giMissing.some((l) => (l === 'node_modules/' ? usesNode : true)))) {
    fixes.push({
      id: 'gitignore', title: gi ? 'Add missing lines to .gitignore (.env, node_modules)' : 'Add a .gitignore', default: true, count: 1,
      detail: 'Stops secrets and installed packages from ever being uploaded to GitHub.',
      run(map) {
        if (!gi) {
          const lines = ['node_modules/', '.env', '.env.*', '!.env.example', 'dist/', 'build/', '*.log', '.DS_Store'];
          if (usesPy) lines.push('__pycache__/', '*.pyc', 'venv/', '.venv/');
          map.set('.gitignore', Buffer.from(lines.join('\n') + '\n'));
          return ['added .gitignore'];
        }
        const add = giMissing.filter((l) => (l === 'node_modules/' ? usesNode : true));
        const base = map.get('.gitignore').toString('utf8');
        map.set('.gitignore', Buffer.from(base.replace(/\s*$/, '\n') + add.join('\n') + '\n'));
        return [`.gitignore: added ${add.join(', ')}`];
      },
    });
  }

  // 5. start script
  const noStart = scan.components.filter((c) => c.lang === 'node' && warnOf('no-start-script', c.id).length && /^node\s+\S+$/.test(c.commands.start || '') && hasEntry(join(c.dir, 'package.json')));
  if (noStart.length) {
    fixes.push({
      id: 'start-script', title: 'Add a "start" script to package.json', default: true, count: noStart.length,
      detail: noStart.map((c) => `${c.dir || 'root'}: "start": "${c.commands.start}"`).join('; '),
      run(map) { const out = []; for (const c of noStart) { const p = join(c.dir, 'package.json'); editJson(map, p, (o) => { o.scripts = o.scripts || {}; o.scripts.start = c.commands.start; }); out.push(`${p}: start = "${c.commands.start}"`); } return out; },
    });
  }

  // 6. engines
  const noEngines = scan.components.filter((c) => c.lang === 'node' && c.shape !== 'none' && !(c.runtime && c.runtime.declared) && hasEntry(join(c.dir, 'package.json')));
  if (noEngines.length) {
    fixes.push({
      id: 'engines', title: 'Pin the Node version in package.json', default: false, count: noEngines.length,
      detail: 'Adds "engines": { "node": "20.x" } so every host uses the same Node major version. Skip if your app needs a different one.',
      run(map) { const out = []; for (const c of noEngines) { const p = join(c.dir, 'package.json'); const v = `${c.runtime.suggested}.x`; editJson(map, p, (o) => { o.engines = { ...(o.engines || {}), node: v }; }); out.push(`${p}: engines.node = ${v}`); } return out; },
    });
  }

  // 7. hard-coded port
  const portComps = scan.components.filter((c) => c.lang === 'node' && warnOf('hardcoded-port', c.id).length);
  if (portComps.length) {
    fixes.push({
      id: 'port-env', title: 'Make the server use the host\'s PORT', default: true, count: portComps.length,
      detail: 'Changes  app.listen(3000)  to  app.listen(process.env.PORT || 3000)  (and  const PORT = 3000  the same way).',
      run(map) {
        const out = [];
        for (const c of portComps) for (const f of nodeFiles(entries, c)) {
          const cur = map.get(f.path); if (!cur) continue;
          let t = cur.toString('utf8'); const before = t;
          t = t.replace(/(\.listen\(\s*)(\d{2,5})(\s*[,)])/g, '$1process.env.PORT || $2$3');
          t = t.replace(/\b(const|let|var)(\s+PORT\s*=\s*)(\d{2,5})(\s*;)/g, '$1$2process.env.PORT || $3$4');
          if (t !== before) { map.set(f.path, Buffer.from(t)); out.push(`${f.path}: reads process.env.PORT`); }
        }
        return out;
      },
    });
  }

  // 8. localhost binding
  const bindComps = scan.components.filter((c) => c.lang === 'node' && warnOf('bind-localhost', c.id).length);
  if (bindComps.length) {
    fixes.push({
      id: 'bind-all', title: 'Listen on 0.0.0.0 instead of localhost', default: true, count: bindComps.length,
      detail: 'Replaces  .listen(PORT, "127.0.0.1")  with  .listen(PORT, "0.0.0.0")  so the site is reachable from outside.',
      run(map) {
        const out = [];
        for (const c of bindComps) for (const f of nodeFiles(entries, c)) {
          const cur = map.get(f.path); if (!cur) continue;
          const t = cur.toString('utf8');
          const n = t.replace(/(\.listen\([^)]*?,\s*)(['"])(?:127\.0\.0\.1|localhost)\2/g, "$1'0.0.0.0'");
          if (n !== t) { map.set(f.path, Buffer.from(n)); out.push(`${f.path}: binds 0.0.0.0`); }
        }
        return out;
      },
    });
  }

  // 9. python requirements
  const pyAdds = [];
  for (const c of scan.components) {
    for (const [wid, pkg] of [['missing-gunicorn', 'gunicorn'], ['missing-uvicorn', 'uvicorn']]) {
      if (warnOf(wid, c.id).length && hasEntry(join(c.dir, 'requirements.txt'))) pyAdds.push({ file: join(c.dir, 'requirements.txt'), pkg });
    }
  }
  if (pyAdds.length) {
    fixes.push({
      id: 'py-requirements', title: `Add ${[...new Set(pyAdds.map((a) => a.pkg))].join(' + ')} to requirements.txt`, default: true, count: pyAdds.length,
      detail: 'Hosts run Flask/Django/FastAPI through this production server.',
      run(map) { const out = []; for (const a of pyAdds) { const t = map.get(a.file).toString('utf8'); map.set(a.file, Buffer.from(t.replace(/\s*$/, '\n') + a.pkg + '\n')); out.push(`${a.file}: added ${a.pkg}`); } return out; },
    });
  }

  // 10. bot keep-alive web port
  const bots = scan.components.filter((c) => c.shape === 'worker' && !c.hasHttp && ['node', 'python'].includes(c.lang) && c.entry && !/\.ts$/.test(c.entry) && hasEntry(join(c.dir, c.entry)));
  if (bots.length) {
    fixes.push({
      id: 'keepalive', title: 'Add a tiny health web port to the bot (for free hosts)', default: false, recommendedFor: ['render', 'koyeb'], count: bots.length,
      detail: 'Render/Koyeb free web services must open a port or they stop the app. Adds a small file that answers "ok" on PORT (only when PORT is set) and one import line in your main file. Then ping /health with UptimeRobot.',
      run(map) {
        const out = [];
        for (const c of bots) {
          const entryPath = join(c.dir, c.entry);
          let src = map.get(entryPath).toString('utf8');
          if (c.lang === 'node') {
            const pkgEntry = entries.find((e) => e.path === join(c.dir, 'package.json'));
            let esm = /\.mjs$/.test(c.entry) || /^\s*import\s.+from\s/m.test(src);
            try { if (pkgEntry && pkgEntry.data && JSON.parse(pkgEntry.data.toString('utf8')).type === 'module') esm = true; } catch { /* ignore */ }
            const file = esm && !/\.mjs$/.test(c.entry) ? 'health-server.js' : (/\.mjs$/.test(c.entry) ? 'health-server.mjs' : 'health-server.js');
            const rel = path.relative(dirOf(entryPath) || '.', join(dirOf(entryPath), file));
            map.set(join(dirOf(entryPath), file), Buffer.from(esm ? NODE_HEALTH_ESM : NODE_HEALTH_CJS));
            const line = esm ? `import './${rel}';\n` : `require('./${rel}');\n`;
            if (src.includes(rel) && src.includes('health-server')) continue;
            const m = src.match(/^(#!.*\n)?(\s*['"]use strict['"];?\s*\n)?/);
            const head = m ? m[0] : '';
            src = head + line + src.slice(head.length);
            map.set(entryPath, Buffer.from(src));
            out.push(`${entryPath}: loads ${file}`);
          } else {
            const target = join(dirOf(entryPath), 'health_server.py');
            map.set(target, Buffer.from(PY_HEALTH));
            if (!/import health_server/.test(src)) {
              const lines = src.split('\n');
              let at = 0;
              while (at < lines.length && (/^#!/.test(lines[at]) || /^#.*coding[:=]/.test(lines[at]))) at++;
              let last = -1;
              lines.forEach((l, i) => { if (/^from __future__ import/.test(l)) last = i; });
              if (last >= 0) at = last + 1;
              lines.splice(at, 0, 'import health_server  # noqa: F401  (tiny web port for free hosts)');
              map.set(entryPath, Buffer.from(lines.join('\n')));
            }
            out.push(`${entryPath}: imports health_server`);
          }
        }
        return out;
      },
    });
  }

  // 11. host config files (needs a chosen host)
  fixes.push({
    id: 'host-files', title: 'Add the config files for the host you chose', default: true, needsHost: true, count: 0,
    detail: 'Adds render.yaml / Procfile / Dockerfile / vercel.json ... in the right folders (existing files are never overwritten; a .generated copy is added instead).',
    run(map, ctx) {
      const out = [];
      const files = (ctx.hostGuide && ctx.hostGuide.files) || [];
      for (const f of files) {
        if (f.name === '.gitignore') continue; // handled by the .gitignore fix
        const place = placeHostFile(f, scan);
        if (!place) continue;
        const target = map.has(place) ? `${place}.generated` : place;
        map.set(target, Buffer.from(f.content));
        out.push(`${map.has(place) && target !== place ? 'kept yours, added ' : 'added '}${target}`);
      }
      return out;
    },
  });

  // 12. notes
  fixes.push({
    id: 'deploy-notes', title: 'Add DEPLOY-NOTES.md (stack, commands, variables, steps, what is left)', default: true, count: 1,
    detail: 'A readable summary inside the ZIP. Lists variable NAMES only, never values.',
    run(map, ctx) { map.set('DEPLOY-NOTES.md', Buffer.from(notesMarkdown(scan, ctx))); return ['added DEPLOY-NOTES.md']; },
  });

  return fixes;
}

function notesMarkdown(scan, ctx) {
  const L = [`# Deploy notes: ${scan.projectName}`, '', `Generated by StackPilot Deploy Advisor${ctx.hostGuide ? ` for **${ctx.hostGuide.name}**` : ''}. Variable names only, never values.`, ''];
  if (ctx.applied && ctx.applied.length) {
    L.push('## Fixed automatically', '', ...ctx.applied.flatMap((a) => [`- **${a.title}**`, ...a.changes.map((c) => `  - ${c}`)]), '');
  }
  if (ctx.remaining && ctx.remaining.length) {
    L.push('## Still needs you', '', ...ctx.remaining.map((w) => `- **${w.title}** (${w.level}): ${w.detail}${w.files && w.files.length ? ` [${w.files.join(', ')}]` : ''}`), '');
  }
  L.push('## Parts', '');
  for (const c of scan.components) {
    L.push(`### ${c.name}${c.dir ? ` (/${c.dir})` : ''}: ${c.frameworkLabel}`, '');
    if (c.commands.install) L.push(`- install: \`${c.commands.install}\``);
    if (c.commands.build) L.push(`- build: \`${c.commands.build}\``);
    if (c.commands.start) L.push(`- start: \`${c.commands.start}\``);
    if (c.commands.outputDir && c.shape === 'static') L.push(`- output folder: \`${c.commands.outputDir}\``);
    if (c.runtime) L.push(`- ${c.runtime.name}: ${c.runtime.declared || c.runtime.suggested}`);
    L.push('');
    if (c.env.length) {
      L.push('| Variable | Required | What it is |', '| --- | --- | --- |', ...c.env.map((e) => `| \`${e.name}\` | ${e.required ? 'yes' : 'no'}${e.buildTime ? ' (build-time)' : ''} | ${e.title}: ${e.how.replace(/\|/g, '/').replace(/\s+/g, ' ').slice(0, 200)} |`), '');
    }
  }
  if (ctx.hostGuide && ctx.hostGuide.steps.length) {
    L.push(`## Steps for ${ctx.hostGuide.name}`, '');
    ctx.hostGuide.steps.forEach((s, i) => { L.push(`${i + 1}. **${s.title}**`); if (s.body) L.push(...s.body.split('\n').map((l) => `   ${l}`)); if (s.code) L.push('', '   ```', ...s.code.split('\n').map((l) => `   ${l}`), '   ```'); L.push(''); });
  }
  return L.join('\n') + '\n';
}

/** Descriptors for the UI (no functions). */
function describeFixes(fixes, scan) {
  return fixes.map((f) => ({ id: f.id, title: f.title, detail: f.detail, default: !!f.default, recommendedFor: f.recommendedFor || [], needsHost: !!f.needsHost, count: f.count }));
}

module.exports = { buildFixes, describeFixes, isJunk, notesMarkdown, JUNK_SEG, placeHostFile };
