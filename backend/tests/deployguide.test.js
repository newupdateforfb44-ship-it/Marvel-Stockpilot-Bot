// tests/deployguide.test.js — Deploy Advisor: ZIP reading, scanning, host guides
const { test } = require('node:test');
const assert = require('node:assert');
const { buildZip } = require('./helpers/zipBuilder');
const { analyzeZip } = require('../services/deployGuide');
const { readZip } = require('../services/deployGuide/zipReader');
const { parseEnvText, jsEnvUses, pyEnvUses } = require('../services/deployGuide/scanner');
const kb = require('../services/deployGuide/envKnowledge');

const host = (r, id) => r.hosts.find((h) => h.id === id);
const envOf = (c, n) => c.env.find((e) => e.name === n);

const EXPRESS = {
  'myapp/package.json': JSON.stringify({ name: 'myapp', engines: { node: '>=18' }, scripts: { start: 'node server.js' }, dependencies: { express: '^4', mongoose: '^8', cloudinary: '^2', 'node-cron': '^3' } }),
  'myapp/package-lock.json': '{}',
  'myapp/server.js': `const express=require('express');const app=express();
const { JWT_SECRET, ADMIN_EMAIL = 'a@b.c' } = process.env;
mongoose.connect(process.env.MONGODB_URI);
const key = process.env.FLW_SECRET_KEY;
if (!process.env.GOOGLE_CLIENT_ID) { throw new Error('missing'); }
const url = process.env.BASE_URL || 'http://localhost:3000';
const tg = '123456789:ABCdefGHIjklMNOpqrsTUVwxyz0123456789';
app.listen(process.env.PORT || 3000);`,
  'myapp/.env.example': '# Mongo\nMONGODB_URI=\nFLW_SECRET_KEY=your_key\nNODE_ENV=development\nSESSION_SECRET=\n',
  'myapp/.env': 'MONGODB_URI=mongodb+srv://bob:hunter2realpass@cluster0.x.mongodb.net/db\nJWT_SECRET=supersecretvalue123456\n',
};

test('express app: stack, commands, env detection', () => {
  const r = analyzeZip(buildZip(EXPRESS), 'myapp.zip');
  assert.equal(r.scan.components.length, 1);
  const c = r.scan.components[0];
  assert.equal(c.shape, 'server');
  assert.equal(c.framework, 'express');
  assert.equal(c.commands.start, 'npm start');
  assert.equal(c.runtime.suggested, '20');
  assert.ok(c.serviceList.some((s) => s.id === 'mongodb'));
  assert.ok(c.integrations.includes('Cloudinary'));
  assert.equal(envOf(c, 'MONGODB_URI').required, true);
  assert.equal(envOf(c, 'JWT_SECRET').required, true);
  assert.ok(envOf(c, 'JWT_SECRET').generate, 'secrets get a generator');
  assert.equal(envOf(c, 'GOOGLE_CLIENT_ID').required, true, 'throw-guard means required');
  assert.equal(envOf(c, 'BASE_URL').required, false, 'has a default');
  assert.equal(envOf(c, 'ADMIN_EMAIL').required, false, 'destructured default');
  assert.equal(envOf(c, 'NODE_ENV').suggested, 'production');
  assert.equal(envOf(c, 'SESSION_SECRET').onlyInExample, true);
  assert.deepEqual(c.platformVars, ['PORT']);
  assert.equal(c.alwaysOn, true); // node-cron
});

test('express app: warnings and secret safety', () => {
  const r = analyzeZip(buildZip(EXPRESS), 'myapp.zip');
  const ids = r.scan.warnings.map((w) => w.id);
  assert.ok(ids.includes('env-committed'));
  assert.ok(ids.includes('hardcoded-secret'));
  assert.ok(ids.includes('localhost-urls'));
  const json = JSON.stringify(r);
  for (const leak of ['hunter2realpass', 'supersecretvalue123456', 'ABCdefGHIjklMNOpqrsTUVwxyz0123456789', 'your_key']) {
    assert.ok(!json.includes(leak), `result must not contain ${leak}`);
  }
});

test('express app: host verdicts', () => {
  const r = analyzeZip(buildZip(EXPRESS), 'myapp.zip');
  assert.ok(['great', 'ok'].includes(host(r, 'render').verdict));
  assert.equal(host(r, 'vercel').verdict, 'no');
  assert.equal(host(r, 'github-pages').verdict, 'no');
  assert.equal(host(r, 'netlify').verdict, 'no');
  assert.equal(host(r, 'vps').verdict, 'great');
  assert.ok(host(r, 'render').steps.length > 4);
  assert.ok(host(r, 'render').files.some((f) => f.name === 'render.yaml' && /startCommand/.test(f.content)));
  assert.ok(host(r, 'vercel').steps.length === 0, 'no steps for an unsuitable host');
  assert.ok(host(r, 'vercel').alternatives.length > 0);
  // env block never lists values
  const yaml = host(r, 'render').files.find((f) => f.name === 'render.yaml').content;
  assert.ok(/key: MONGODB_URI\s+sync: false/.test(yaml));
  assert.ok(/key: SESSION_SECRET\s+generateValue: true/.test(yaml));
});

const VITE = {
  'site/package.json': JSON.stringify({ name: 'site', scripts: { build: 'vite build' }, dependencies: { react: '^18', 'react-router-dom': '^6' }, devDependencies: { vite: '^5' } }),
  'site/src/api.js': 'export const A = import.meta.env.VITE_API_URL; export const K = import.meta.env.VITE_SECRET_TOKEN; const m = import.meta.env.MODE;',
  'site/index.html': '<div id=root></div>',
};
test('vite SPA: static, build-time vars, spa rewrite, public secret warning', () => {
  const r = analyzeZip(buildZip(VITE), 'site.zip');
  const c = r.scan.components[0];
  assert.equal(c.shape, 'static');
  assert.equal(c.commands.outputDir, 'dist');
  assert.equal(c.spa, true);
  assert.equal(envOf(c, 'VITE_API_URL').buildTime, true);
  assert.ok(!envOf(c, 'MODE'));
  assert.ok(r.scan.warnings.some((w) => w.id === 'public-secret'));
  assert.equal(host(r, 'vercel').verdict, 'great');
  assert.equal(host(r, 'github-pages').verdict, 'great');
  assert.equal(host(r, 'cloudflare').verdict, 'great');
  assert.ok(host(r, 'netlify').files.some((f) => f.name === 'netlify.toml' && /\/index\.html/.test(f.content)));
  assert.ok(host(r, 'vercel').files.some((f) => f.name === 'vercel.json'));
});

test('flask app: gunicorn command and missing gunicorn warning', () => {
  const r = analyzeZip(buildZip({
    'requirements.txt': 'flask==3.0.0\nrequests\n',
    'app.py': 'import os\nfrom flask import Flask\napp = Flask(__name__)\nTOKEN = os.environ["API_TOKEN"]\nDB = os.getenv("DATABASE_URL")\nPORT = int(os.environ.get("PORT", 5000))\napp.run()\n',
    'runtime.txt': 'python-3.11.4',
  }), 'flask.zip');
  const c = r.scan.components[0];
  assert.equal(c.framework, 'flask');
  assert.equal(c.commands.start, 'gunicorn app:app --bind 0.0.0.0:$PORT');
  assert.equal(c.runtime.suggested, '3.11');
  assert.ok(r.scan.warnings.some((w) => w.id === 'missing-gunicorn'));
  assert.equal(envOf(c, 'API_TOKEN').required, true);
  assert.equal(envOf(c, 'PORT'), undefined);
  assert.equal(host(r, 'vercel').verdict, 'no');
  assert.ok(host(r, 'vps').files.some((f) => /systemd/.test(f.name)));
});

test('python telegram bot: worker, keep-alive note on Render, not cPanel', () => {
  const r = analyzeZip(buildZip({
    'requirements.txt': 'aiogram==3.4\n',
    'bot.py': 'import os\nfrom aiogram import Bot, Dispatcher\nTOKEN=os.getenv("BOT_TOKEN")\nADMIN=os.getenv("ADMIN_ID")\nasync def main(): await dp.start_polling(bot)\n',
  }), 'bot.zip');
  const c = r.scan.components[0];
  assert.equal(c.shape, 'worker');
  assert.equal(c.commands.start, 'python bot.py');
  assert.equal(envOf(c, 'BOT_TOKEN').group, 'Telegram');
  assert.ok(/botfather/i.test(envOf(c, 'BOT_TOKEN').how));
  assert.equal(host(r, 'cpanel').verdict, 'no');
  assert.equal(host(r, 'vercel').verdict, 'no');
  const render = host(r, 'render');
  assert.equal(render.verdict, 'ok');
  assert.ok(render.steps.some((s) => /Keep .* awake/.test(s.title)));
  assert.ok(render.cautions.some((x) => /sleep/.test(x.text)));
  assert.ok(host(r, 'railway').verdict === 'great');
});

test('monorepo (GitHub-style root folder): components, shared vars, ordering step', () => {
  const r = analyzeZip(buildZip({
    'repo-main/backend/package.json': JSON.stringify({ scripts: { start: 'node server.js' }, dependencies: { express: '1' } }),
    'repo-main/backend/server.js': 'app.listen(process.env.PORT||3000);const s=process.env.WORKER_SECRET;const f=process.env.FRONTEND_ORIGIN;',
    'repo-main/frontend/package.json': JSON.stringify({ scripts: { build: 'vite build' }, devDependencies: { vite: '5' }, dependencies: { react: '18' } }),
    'repo-main/frontend/src/a.js': 'import.meta.env.VITE_API_URL',
    'repo-main/worker/package.json': JSON.stringify({ scripts: { start: 'node w.js' }, dependencies: { express: '1' } }),
    'repo-main/worker/w.js': 'const s=process.env.WORKER_SECRET; require("http").createServer().listen(process.env.PORT);',
  }), 'repo-main.zip');
  assert.equal(r.scan.rootFolderStripped, true);
  assert.deepEqual(r.scan.components.map((c) => c.dir).sort(), ['backend', 'frontend', 'worker']);
  assert.deepEqual(r.scan.shared.map((s) => s.name), ['WORKER_SECRET']);
  const g = host(r, 'render');
  assert.ok(g.steps.some((s) => /address variables/.test(s.title)));
  assert.equal(host(r, 'vercel').verdict, 'partial');
  assert.ok(host(r, 'render').files[0].content.split('- type:').length === 4);
});

test('plain PHP and static html', () => {
  const php = analyzeZip(buildZip({ 'index.php': '<?php $d = getenv("DB_HOST"); $k = $_ENV["APP_KEY"];' }), 'p.zip');
  assert.equal(php.scan.components[0].lang, 'php');
  assert.equal(host(php, 'cpanel').verdict, 'great');
  assert.equal(host(php, 'vercel').verdict, 'no');
  const st = analyzeZip(buildZip({ 'index.html': '<h1>hi</h1>', 'style.css': 'a{}' }), 's.zip');
  assert.equal(st.scan.components[0].shape, 'static');
  assert.equal(host(st, 'github-pages').verdict, 'great');
  assert.equal(host(st, 'cpanel').verdict, 'great');
});

test('zip reader rejects garbage and ignores traversal / node_modules', () => {
  assert.throws(() => analyzeZip(Buffer.from('not a zip at all, definitely not')), /valid ZIP/);
  assert.throws(() => analyzeZip(Buffer.alloc(0)), /Empty/);
  const z = buildZip({ '../evil.js': 'x', 'ok/package.json': '{}', 'ok/node_modules/a/index.js': 'process.env.NOPE', 'ok/index.js': 'process.env.REAL' });
  const rz = readZip(z);
  assert.ok(!rz.files.some((f) => f.path.includes('..')));
  const r = analyzeZip(z, 'x.zip');
  assert.ok(r.scan.warnings.some((w) => w.id === 'node-modules-included'));
  assert.ok(!JSON.stringify(r).includes('NOPE'));
});

test('nothing recognizable gives a clear error finding, no crash', () => {
  const r = analyzeZip(buildZip({ 'notes.txt': 'hello' }), 'n.zip');
  assert.equal(r.scan.components.length, 0);
  assert.ok(r.scan.warnings.some((w) => w.id === 'nothing-found'));
  assert.ok(r.hosts.every((h) => h.verdict === 'no'));
});

test('env parsing helpers', () => {
  const v = parseEnvText('# a note\nA=1\nexport B="two words"\n# C=old\nD=x # trailing\n');
  assert.deepEqual(v.map((x) => [x.name, x.value]), [['A', '1'], ['B', 'two words'], ['D', 'x']]);
  assert.equal(v[0].comment, 'a note');
  assert.deepEqual(jsEnvUses('const a = process.env["X_Y"] ?? 1; const {P, Q = 2} = process.env;').map((u) => [u.name, u.def]), [['X_Y', true], ['P', false], ['Q', true]]);
  assert.deepEqual(pyEnvUses('os.environ.get("A", "x"); os.getenv("B"); os.environ["C"]').map((u) => [u.name, u.def]), [['C', false], ['A', true], ['B', false]]);
});

test('knowledge base: values can be generated and unknown names still get help', () => {
  assert.equal(kb.makeValue('hex32').length, 64);
  assert.ok(Buffer.from(kb.makeValue('b64-32'), 'base64').length === 32);
  assert.equal(kb.makeValue('password').length, 24);
  assert.ok(kb.describe('SMM_API_KEY').how.includes('Smm'));
  assert.equal(kb.describe('RENDER_EXTERNAL_URL').known, false);
  assert.ok(kb.isPlatformVar('RENDER_EXTERNAL_URL'));
  assert.ok(kb.describe('FLUTTERWAVE_SECRET_KEY').known);
});

// ------------------------------------------------------------------ fixed ZIP
const { fixZip } = require('../services/deployGuide');
const ALL = ['remove-junk', 'remove-env', 'env-example', 'gitignore', 'start-script', 'engines', 'port-env', 'bind-all', 'py-requirements', 'keepalive', 'host-files', 'deploy-notes'];
const filesOf = (zip) => Object.fromEntries(readZip(zip).files.map((f) => [f.path, f.data ? f.data.toString('utf8') : null]));

const BROKEN = {
  'proj-main/package.json': JSON.stringify({ name: 'proj', main: 'server.js', dependencies: { express: '4', 'express-rate-limit': '7' } }, null, 4) + '\n',
  'proj-main/server.js': "const express = require('express');\nconst app = express();\nconst k = process.env.API_KEY;\napp.listen(3000, '127.0.0.1', () => console.log('up'));\n",
  'proj-main/.env': 'API_KEY=topsecretvalue987654\n',
  'proj-main/node_modules/x/index.js': 'module.exports = 1',
  'proj-main/__pycache__/a.pyc': 'bin',
  'proj-main/logo.png': Buffer.from([137, 80, 78, 71, 0, 1, 2, 3, 255]),
};

test('fixZip: repairs the project and keeps the top folder + binary files', () => {
  const before = analyzeZip(buildZip(BROKEN), 'proj-main.zip');
  const ids = before.fixes.map((f) => f.id);
  for (const id of ['remove-junk', 'remove-env', 'env-example', 'gitignore', 'start-script', 'port-env', 'bind-all', 'deploy-notes']) assert.ok(ids.includes(id), `offers ${id}`);

  const r = fixZip(buildZip(BROKEN), 'proj-main.zip', { fixIds: ALL });
  const f = filesOf(r.zip);
  assert.equal(r.filename, 'proj-main-fixed.zip');
  assert.ok(!Object.keys(f).some((p) => /node_modules|__pycache__|\.env$/.test(p)), 'junk and .env gone');
  assert.ok(f['proj-main/.gitignore'].includes('.env'));
  assert.ok(f['proj-main/.env.example'].includes('API_KEY='));
  assert.ok(!f['proj-main/.env.example'].includes('topsecretvalue987654'));
  assert.match(f['proj-main/server.js'], /listen\(process\.env\.PORT \|\| 3000, '0\.0\.0\.0'/);
  const pkg = JSON.parse(f['proj-main/package.json']);
  assert.equal(pkg.scripts.start, 'node server.js');
  assert.ok(f['proj-main/package.json'].startsWith('{\n    "name"'), '4-space indent preserved');
  assert.equal(Buffer.from(readZip(r.zip).files.find((x) => x.path === 'proj-main/logo.png').data).toString('hex'), '89504e470001020 3ff'.replace(' ', ''));
  assert.ok(f['proj-main/DEPLOY-NOTES.md'].includes('Fixed automatically'));
  assert.ok(!JSON.stringify(f).includes('topsecretvalue987654'));
  // re-scan of the result: the fixed problems are gone, the rate-limit one remains for the user
  const after = analyzeZip(r.zip, 'x.zip');
  const left = after.scan.warnings.map((w) => w.id);
  for (const gone of ['env-committed', 'hardcoded-port', 'bind-localhost', 'no-start-script', 'node-modules-included']) assert.ok(!left.includes(gone), `${gone} fixed`);
  assert.ok(left.includes('rate-limit-proxy'));
  assert.ok(r.remaining.some((w) => w.id === 'rate-limit-proxy'));
});

test('fixZip: only selected fixes run', () => {
  const r = fixZip(buildZip(BROKEN), 'proj-main.zip', { fixIds: ['gitignore'] });
  const f = filesOf(r.zip);
  assert.ok(f['proj-main/.env'], '.env kept when not selected');
  assert.ok(f['proj-main/node_modules/x/index.js'], 'junk kept when not selected');
  assert.ok(f['proj-main/.gitignore']);
  assert.ok(!f['proj-main/DEPLOY-NOTES.md']);
  assert.deepEqual(r.applied.map((a) => a.id), ['gitignore']);
});

test('fixZip: bot keep-alive (python + node), requirements, host files', () => {
  const py = buildZip({
    'requirements.txt': 'flask\n',
    'app.py': 'from flask import Flask\napp = Flask(__name__)\n',
    '.gitignore': '.env\n',
  });
  const r1 = fixZip(py, 'flask.zip', { hostId: 'heroku', fixIds: ['py-requirements', 'host-files'] });
  const f1 = filesOf(r1.zip);
  assert.match(f1['requirements.txt'], /flask\ngunicorn\n/);
  assert.match(f1['Procfile'], /^web: gunicorn app:app/);

  const bot = buildZip({
    'requirements.txt': 'aiogram\n',
    'bot.py': '#!/usr/bin/env python\nfrom __future__ import annotations\nimport os\nTOKEN=os.getenv("BOT_TOKEN")\n',
  });
  const r2 = fixZip(bot, 'bot.zip', { hostId: 'render', fixIds: ['keepalive'] });
  const f2 = filesOf(r2.zip);
  assert.ok(f2['health_server.py'].includes('HTTPServer'));
  assert.match(f2['bot.py'], /from __future__ import annotations\nimport health_server/);

  const nb = buildZip({
    'package.json': JSON.stringify({ scripts: { start: 'node index.js' }, dependencies: { telegraf: '4' } }),
    'index.js': "'use strict';\nconst { Telegraf } = require('telegraf');\nnew Telegraf(process.env.BOT_TOKEN).launch();\n",
  });
  const r3 = fixZip(nb, 'nb.zip', { fixIds: ['keepalive'] });
  const f3 = filesOf(r3.zip);
  assert.match(f3['index.js'], /^'use strict';\nrequire\('\.\/health-server\.js'\);/);
  assert.ok(f3['health-server.js'].includes('process.env.PORT'));
});

test('fixZip: host files never overwrite yours; server-only files are skipped; no host skips cleanly', () => {
  const z = buildZip({ 'package.json': JSON.stringify({ scripts: { start: 'node s.js' }, dependencies: { express: '4' } }), 's.js': 'app.listen(process.env.PORT)', Procfile: 'web: mine\n' });
  const r = fixZip(z, 'a.zip', { hostId: 'heroku', fixIds: ['host-files'] });
  const f = filesOf(r.zip);
  assert.equal(f.Procfile, 'web: mine\n');
  assert.match(f['Procfile.generated'], /^web: npm start/);
  const v = fixZip(z, 'a.zip', { hostId: 'vps', fixIds: ['host-files'] });
  assert.ok(!Object.keys(filesOf(v.zip)).some((p) => p.startsWith('/')));
  const none = fixZip(z, 'a.zip', { fixIds: ['host-files'] });
  assert.match(none.applied[0].changes[0], /no host was chosen/);
});

test('fixZip: refuses to silently drop files it cannot read', () => {
  assert.throws(() => fixZip(Buffer.from('nope nope nope nope nope nope'), 'x.zip', { fixIds: ['gitignore'] }), /valid ZIP/);
});

test('new checks: frontend env prefix, big files, SMTP on Render', () => {
  const r = analyzeZip(buildZip({
    'package.json': JSON.stringify({ scripts: { build: 'vite build' }, devDependencies: { vite: '5' }, dependencies: { react: '18' } }),
    'src/a.js': 'const s = process.env.API_SECRET; const ok = import.meta.env.VITE_OK;',
    'index.html': '<div id=root></div>',
  }), 'a.zip');
  assert.ok(r.scan.warnings.some((w) => w.id === 'frontend-env-prefix'));
  const m = analyzeZip(buildZip({ 'package.json': JSON.stringify({ scripts: { start: 'node s.js' }, dependencies: { express: '4', nodemailer: '6' } }), 's.js': 'app.listen(process.env.PORT)' }), 'm.zip');
  assert.ok(m.hosts.find((h) => h.id === 'render').cautions.some((c) => /SMTP/.test(c.text)));
});
