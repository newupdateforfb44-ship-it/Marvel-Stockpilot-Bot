// services/deployGuide/scanner.js — rule-based project scanner (no AI).
//
// Input : the files of an uploaded ZIP  [{ path, size, data: Buffer|null }]
// Output: a plain object describing the project: its parts ("components"),
//         the commands to build/run each one, every environment variable the
//         code reads (with required/optional + a plain-English explanation),
//         the outside services it needs, and warnings about things that
//         break on a host.
//
// Secret safety: values found in .env files or in code are NEVER copied into
// the result. Only variable names, file names and finding types are reported.
const path = require('path');
const envKb = require('./envKnowledge');

// ---------------------------------------------------------------- constants
const IGNORE_SEGMENTS = new Set([
  'node_modules', '.git', 'venv', '.venv', '__pycache__', '.next', '.nuxt', '.output', '.cache', '.turbo',
  'coverage', '.idea', '.vscode', 'site-packages', 'vendor', 'bower_components', '.svelte-kit', '.parcel-cache',
  'dist', 'build', 'out', '.gradle', 'target', '.pytest_cache', '.mypy_cache', '.tox',
]);
const CODE_EXT = /\.(js|mjs|cjs|jsx|ts|tsx|vue|svelte|py|php|rb)$/i;
const TEST_PATH = /(^|\/)(__tests__|tests?|spec|e2e|cypress|mocks?|fixtures?)\/|\.(test|spec)\.[a-z]+$|(^|\/)test_[^/]+\.py$|_test\.py$/i;
const SAMPLE_PATH = /(^|\/)(templates?|examples?|samples?|boilerplates?|starters?)(\/|\.[a-z]+$)/i; // code that is itself sample content
const ENV_FILE = /(^|\/)\.env(\.[A-Za-z0-9_-]+)?$/;
const ENV_EXAMPLE = /(^|\/)\.env\.(example|sample|template|dist|defaults?)$|(^|\/)(env|\.env)[._-](example|sample|template)$|(^|\/)example\.env$|(^|\/)sample\.env$/i;
const READ_NAMES = new Set([
  'package.json', 'tsconfig.json', 'composer.json', 'Pipfile', 'pyproject.toml', 'runtime.txt', '.python-version', '.nvmrc',
  '.node-version', 'Procfile', 'Dockerfile', 'angular.json', 'app.json', 'render.yaml', 'vercel.json', 'netlify.toml',
  'fly.toml', 'wsgi.py', 'manage.py', '.tool-versions', '.gitignore',
]);

const lockfileToManager = [
  ['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['bun.lockb', 'bun'], ['bun.lock', 'bun'], ['package-lock.json', 'npm'],
];

const SERVER_FW = {
  express: 'Express', fastify: 'Fastify', koa: 'Koa', '@hapi/hapi': 'Hapi', hapi: 'Hapi', '@nestjs/core': 'NestJS',
  restify: 'Restify', hono: 'Hono', polka: 'Polka', '@adonisjs/core': 'AdonisJS', sails: 'Sails', 'json-server': 'json-server',
};
const BOT_LIBS = {
  telegraf: 'Telegraf', 'node-telegram-bot-api': 'node-telegram-bot-api', grammy: 'grammY', 'discord.js': 'discord.js',
  '@whiskeysockets/baileys': 'Baileys (WhatsApp)', baileys: 'Baileys (WhatsApp)', '@adiwajshing/baileys': 'Baileys (WhatsApp)',
  'whatsapp-web.js': 'whatsapp-web.js', '@slack/bolt': 'Slack Bolt', 'tmi.js': 'tmi.js', 'mineflayer': 'Mineflayer',
};
// [dependency, id, label, kind, outDir]
const FRONTEND_FW = [
  ['next', 'next', 'Next.js', 'ssr'],
  ['nuxt', 'nuxt', 'Nuxt', 'ssr'],
  ['@remix-run/react', 'remix', 'Remix', 'ssr'],
  ['@remix-run/node', 'remix', 'Remix', 'ssr'],
  ['@sveltejs/kit', 'sveltekit', 'SvelteKit', 'ssr'],
  ['astro', 'astro', 'Astro', 'static', 'dist'],
  ['gatsby', 'gatsby', 'Gatsby', 'static', 'public'],
  ['@docusaurus/core', 'docusaurus', 'Docusaurus', 'static', 'build'],
  ['vitepress', 'vitepress', 'VitePress', 'static', 'docs/.vitepress/dist'],
  ['@angular/core', 'angular', 'Angular', 'static', 'dist'],
  ['react-scripts', 'cra', 'Create React App', 'static', 'build'],
  ['@vue/cli-service', 'vuecli', 'Vue CLI', 'static', 'dist'],
  ['vite', 'vite', 'Vite', 'static', 'dist'],
  ['parcel', 'parcel', 'Parcel', 'static', 'dist'],
];
const UI_LIBS = ['react', 'vue', 'svelte', 'preact', 'solid-js', 'lit', 'react-dom'];
const ROUTER_LIBS = ['react-router-dom', 'react-router', 'vue-router', '@angular/router', 'wouter', '@tanstack/react-router', 'svelte-routing', 'page'];

const NODE_DB = {
  mongoose: 'mongodb', mongodb: 'mongodb', pg: 'postgres', 'pg-promise': 'postgres', postgres: 'postgres', mysql: 'mysql', mysql2: 'mysql',
  sequelize: 'sql', typeorm: 'sql', knex: 'sql', '@prisma/client': 'prisma', prisma: 'prisma', drizzle_orm: 'sql', 'drizzle-orm': 'sql',
  redis: 'redis', ioredis: 'redis', '@upstash/redis': 'upstash', '@supabase/supabase-js': 'supabase', 'firebase-admin': 'firebase', firebase: 'firebase',
};
const PY_DB = {
  pymongo: 'mongodb', motor: 'mongodb', mongoengine: 'mongodb', psycopg2: 'postgres', 'psycopg2-binary': 'postgres', psycopg: 'postgres', asyncpg: 'postgres',
  pymysql: 'mysql', mysqlclient: 'mysql', 'mysql-connector-python': 'mysql', aiomysql: 'mysql', sqlalchemy: 'sql', redis: 'redis', 'upstash-redis': 'upstash',
  supabase: 'supabase', 'firebase-admin': 'firebase', 'dj-database-url': 'sql',
};
const SERVICE_INFO = {
  mongodb: { name: 'MongoDB', setup: 'Create a free MongoDB Atlas cluster (mongodb.com/atlas), add a database user, allow 0.0.0.0/0 under Network Access, copy the connection string.' },
  postgres: { name: 'PostgreSQL', setup: 'Create a Postgres database (Neon, Supabase, Railway or the host\'s own Postgres) and copy its connection string.' },
  mysql: { name: 'MySQL', setup: 'Create a MySQL database (your host\'s MySQL, Railway, Aiven...) and note host, user, password, database name.' },
  sql: { name: 'SQL database', setup: 'Create the database the code is configured for (Postgres is the usual choice) and copy its connection string.' },
  prisma: { name: 'Prisma database', setup: 'Create the database set in prisma/schema.prisma, put its URL in DATABASE_URL, and run "npx prisma migrate deploy" once (or as part of the build).' },
  redis: { name: 'Redis', setup: 'Create a Redis instance (Upstash free tier, Redis Cloud, or the host\'s own) and copy its URL.' },
  upstash: { name: 'Upstash Redis', setup: 'Create a free database at console.upstash.com and copy the REST URL and REST token.' },
  supabase: { name: 'Supabase', setup: 'Create a project at supabase.com and copy the project URL and keys from Settings > API.' },
  firebase: { name: 'Firebase', setup: 'Create a Firebase project and a service-account key (Project settings > Service accounts).' },
};
const INTEGRATIONS = {
  stripe: 'Stripe', 'flutterwave-node-v3': 'Flutterwave', flutterwave: 'Flutterwave', paystack: 'Paystack', 'paystack-node': 'Paystack', cloudinary: 'Cloudinary',
  nodemailer: 'Email (SMTP)', resend: 'Resend', '@sendgrid/mail': 'SendGrid', 'google-auth-library': 'Google sign-in', 'passport-google-oauth20': 'Google sign-in',
  passport: 'Passport login', openai: 'OpenAI', '@anthropic-ai/sdk': 'Anthropic', 'groq-sdk': 'Groq', '@google/generative-ai': 'Google Gemini',
  twilio: 'Twilio', 'aws-sdk': 'AWS', '@aws-sdk/client-s3': 'AWS S3', 'web-push': 'Web push', 'socket.io': 'WebSockets',
  stripe_py: 'Stripe', paystackapi: 'Paystack', cloudinary_py: 'Cloudinary', groq: 'Groq', openai_py: 'OpenAI', anthropic: 'Anthropic',
};

const SECRET_PATTERNS = [
  ['Telegram bot token', /\b\d{8,10}:[A-Za-z0-9_-]{34,36}\b/],
  ['Stripe live key', /\b(sk|rk)_live_[A-Za-z0-9]{16,}/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Database URL with password', /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis|rediss):\/\/[^\s'"`:@/]+:(?!(?:password|pass|pwd|passwd|secret|changeme|your[^@]*|xxx+|\*+|<[^>]*>|\$\{[^}]*\}|\{[^}]*\}|%s|\.\.\.)@)[^\s'"`@/]{3,}@[^\s'"`]+/i],
  ['Private key', /-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}/],
  ['Groq API key', /\bgsk_[A-Za-z0-9]{20,}\b/],
  ['OpenAI-style key', /\bsk-(proj-|ant-)?[A-Za-z0-9_-]{32,}\b/],
  ['Flutterwave key', /\bFLWSECK(_TEST)?-[A-Za-z0-9]{16,}/],
];

// ---------------------------------------------------------------- helpers
const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const baseOf = (p) => p.slice(p.lastIndexOf('/') + 1);
const isIgnored = (p) => p.split('/').slice(0, -1).some((s) => IGNORE_SEGMENTS.has(s));
const text = (f) => (f && f.data ? f.data.toString('utf8') : '');
const clean = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim();

function commonRoot(paths) {
  if (!paths.length) return '';
  const first = paths[0].split('/')[0];
  if (!paths.every((p) => p.includes('/') && p.split('/')[0] === first)) return '';
  return first + '/';
}

/** True if the ZIP read step should inflate this file. Keeps scans fast and small. */
function wantRead(p, size) {
  if (isIgnored(p)) return false;
  if (/\.min\.(js|css)$/i.test(p)) return false;
  const b = baseOf(p);
  if (READ_NAMES.has(b)) return true;
  if (ENV_FILE.test(p) || ENV_EXAMPLE.test(p)) return true;
  if (/^requirements.*\.txt$/i.test(b) || /^Dockerfile/.test(b)) return true;
  if (/(vite|next|nuxt|astro|svelte|vue)\.config\.(js|mjs|cjs|ts)$/i.test(b)) return true;
  return CODE_EXT.test(b) && size <= 300 * 1024;
}

function parseEnvText(src) {
  const out = [];
  let comment = '';
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { comment = ''; continue; }
    if (line.startsWith('#')) {
      const body = line.replace(/^#+\s*/, '');
      if (/^(export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=/.test(body)) { comment = ''; continue; } // commented-out variable
      if (/^[-=_*#~\s]{2,}/.test(body) || /[-=_*~]{3,}\s*$/.test(body)) { comment = ''; continue; } // section header
      comment = comment ? `${comment} ${body}` : body;
      continue;
    }
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '');
    out.push({ name: m[1], value: v, comment: comment.slice(0, 200) });
    comment = '';
  }
  return out;
}

const looksPlaceholder = (v) => !v || /^(your|xxx|changeme|change_me|<.*>|\.\.\.|example|replace|todo|insert|put_|enter|none|null|undefined|secret$|password$)/i.test(v.trim()) || /^\*+$/.test(v.trim()) || /your[-_ .]|xxxx|<[^>]+>|example\.(com|org)|\bchange[-_ ]?me\b/i.test(v);
const looksSecretValue = (v) => SECRET_PATTERNS.some(([, re]) => re.test(v)) || (v.length >= 24 && /[A-Za-z]/.test(v) && /\d/.test(v) && !/\s/.test(v) && !/^https?:\/\//.test(v));

// ---------------------------------------------------------------- env usage extraction
function jsEnvUses(src, publicOnly) {
  const uses = [];
  const push = (name, o) => { if (name) uses.push({ name, def: false, guard: false, strict: false, ...o }); };
  let m;
  const re1 = /process\.env\.([A-Za-z_][A-Za-z0-9_]*)/g;
  while ((m = re1.exec(src))) {
    const after = src.slice(m.index + m[0].length, m.index + m[0].length + 100);
    const before = src.slice(Math.max(0, m.index - 60), m.index);
    const def = /^\s*(\|\||\?\?)\s*(?!(''|""|``)\s*[;,)\n])\S/.test(after);
    const neg = /!\s*$/.test(before);
    const strict = neg && /throw|exit\(|process\.exit|Error\(/.test(src.slice(m.index, m.index + 220));
    const guard = !strict && (/\bif\s*\(\s*!?\s*$/.test(before) || /(\|\||\?\?|&&)\s*$/.test(before) || /^\s*(\?[^?.]|&&|[!=]==?\s)/.test(after));
    push(m[1], { def, guard, strict });
  }
  const re2 = /process\.env\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\]/g;
  while ((m = re2.exec(src))) {
    const after = src.slice(m.index + m[0].length, m.index + m[0].length + 100);
    push(m[1], { def: /^\s*(\|\||\?\?)\s*\S/.test(after) });
  }
  const re3 = /(?:const|let|var)\s*\{([^}]+)\}\s*=\s*process\.env\b/g;
  while ((m = re3.exec(src))) {
    for (const part of m[1].split(',')) {
      const p = part.trim();
      if (!p || p.startsWith('...')) continue;
      const nm = p.match(/^([A-Za-z_][A-Za-z0-9_]*)/);
      if (nm) push(nm[1], { def: p.includes('=') });
    }
  }
  const re4 = /import\.meta\.env\.([A-Za-z_][A-Za-z0-9_]*)/g;
  while ((m = re4.exec(src))) {
    if (['MODE', 'DEV', 'PROD', 'SSR', 'BASE_URL'].includes(m[1])) continue;
    const after = src.slice(m.index + m[0].length, m.index + m[0].length + 60);
    push(m[1], { def: /^\s*(\|\||\?\?)\s*\S/.test(after), buildTime: true });
  }
  return publicOnly ? uses.filter((u) => envKb.isPublicBuildVar(u.name)) : uses;
}

function pyEnvUses(src) {
  const uses = [];
  let m;
  const push = (name, def) => uses.push({ name, def, guard: false, strict: !def });
  const reIdx = /os\.environ\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\]/g;
  while ((m = reIdx.exec(src))) push(m[1], false);
  const reGet = /os\.(?:environ\.get|getenv)\(\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*(?:,\s*([^)]*))?\)/g;
  while ((m = reGet.exec(src))) {
    const d = (m[2] || '').trim();
    uses.push({ name: m[1], def: !!d && !/^None$/.test(d), guard: false, strict: false });
  }
  // python-decouple / django-environ / environs / pydantic-style helpers
  const reCfg = /\b(?:config|env|environ|Env)(?:\.(?:str|int|bool|float|list|get|url))?\(\s*['"]([A-Z][A-Z0-9_]{2,})['"]\s*(?:,\s*([^)]*))?\)/g;
  while ((m = reCfg.exec(src))) uses.push({ name: m[1], def: /default\s*=/.test(m[2] || '') || (!!m[2] && !/^\s*$/.test(m[2])), guard: false, strict: false });
  return uses;
}

function phpEnvUses(src) {
  const uses = [];
  let m;
  const re = /(?:getenv|env)\(\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*(?:,\s*([^)]*))?\)/g;
  while ((m = re.exec(src))) uses.push({ name: m[1], def: !!(m[2] || '').trim(), guard: false, strict: false });
  const re2 = /\$_(?:ENV|SERVER)\[\s*['"]([A-Z][A-Za-z0-9_]*)['"]\s*\]/g;
  while ((m = re2.exec(src))) uses.push({ name: m[1], def: false, guard: false, strict: false });
  return uses;
}

// ---------------------------------------------------------------- dependency parsing
function parsePyDeps(files) {
  const deps = new Set();
  const add = (n) => { n = String(n).trim().toLowerCase().replace(/_/g, '-'); if (n) deps.add(n); };
  for (const f of files) {
    const b = baseOf(f.path);
    const t = text(f);
    if (/^requirements.*\.txt$/i.test(b)) {
      for (const line of t.split(/\r?\n/)) {
        const l = line.split('#')[0].trim();
        if (!l || l.startsWith('-')) continue;
        const m = l.match(/^([A-Za-z0-9][A-Za-z0-9._-]*)/);
        if (m) add(m[1]);
      }
    } else if (b === 'pyproject.toml') {
      const dep = t.match(/dependencies\s*=\s*\[([\s\S]*?)\]/);
      if (dep) for (const s of dep[1].matchAll(/["']([A-Za-z0-9][A-Za-z0-9._-]*)/g)) add(s[1]);
      const poetry = t.match(/\[tool\.poetry\.dependencies\]([\s\S]*?)(\n\[|$)/);
      if (poetry) for (const s of poetry[1].matchAll(/^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/gm)) add(s[1]);
    } else if (b === 'Pipfile') {
      const pk = t.match(/\[packages\]([\s\S]*?)(\n\[|$)/);
      if (pk) for (const s of pk[1].matchAll(/^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/gm)) add(s[1]);
    }
  }
  return deps;
}

// ---------------------------------------------------------------- component discovery
function findComponentDirs(paths) {
  const set = new Set(paths);
  const live = paths.filter((p) => !isIgnored(p));
  const dirs = new Map(); // dir -> lang
  const consider = (dir, lang) => { if (dir.split('/').filter(Boolean).length <= 3 && !dirs.has(dir)) dirs.set(dir, lang); };
  for (const p of live) {
    const b = baseOf(p);
    const d = dirOf(p);
    if (b === 'package.json') consider(d, 'node');
    else if (['requirements.txt', 'pyproject.toml', 'Pipfile', 'setup.py'].includes(b) || /^requirements.*\.txt$/i.test(b)) consider(d, 'python');
    else if (b === 'composer.json') consider(d, 'php');
  }
  // dirs holding both node and python manifests: Node wins (reported as a warning later)
  // plain PHP (index.php, no composer)
  for (const p of live) {
    if (baseOf(p) === 'index.php' && !dirs.has(dirOf(p)) && ![...dirs.keys()].some((d) => d && dirOf(p).startsWith(d + '/'))) consider(dirOf(p), 'php');
  }
  // static sites: index.html outside any component
  const inComp = (d) => [...dirs.keys()].some((c) => (c === '' ? false : d === c || d.startsWith(c + '/')));
  const SKIP_STATIC = new Set(['public', 'static', 'src', 'assets', 'dist', 'build', 'templates', 'views', 'docs', 'test', 'tests', 'www']);
  for (const p of live) {
    if (baseOf(p) !== 'index.html') continue;
    const d = dirOf(p);
    if (dirs.has(d) || inComp(d)) continue;
    if (d && SKIP_STATIC.has(baseOf(d))) continue;
    if (d.split('/').filter(Boolean).length > 1) continue;
    if (d === '' && dirs.has('')) continue;
    consider(d, 'static');
  }
  // Dockerfile-only projects
  for (const p of live) {
    if (/^Dockerfile$/.test(baseOf(p)) && !dirs.has(dirOf(p)) && !inComp(dirOf(p)) && !(dirOf(p) === '' && dirs.size)) consider(dirOf(p), 'docker');
  }
  void set;
  return dirs;
}

// ---------------------------------------------------------------- per-component analysis
function pick(files, names) {
  for (const n of names) { const f = files.find((x) => x.path === n); if (f) return f; }
  return null;
}

function analyzeNode(comp, files, ctx) {
  const rel = (p) => (comp.dir ? p.slice(comp.dir.length + 1) : p);
  const own = files.map((f) => ({ ...f, rel: rel(f.path) }));
  const pkgFile = own.find((f) => f.rel === 'package.json');
  let pkg = {};
  try { pkg = JSON.parse(text(pkgFile) || '{}'); } catch { ctx.warn({ id: 'bad-package-json', level: 'error', title: 'package.json is not valid JSON', detail: `${pkgFile.path} could not be parsed, so commands may be wrong.`, files: [pkgFile.path] }); }
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  const has = (n) => Object.prototype.hasOwnProperty.call(deps, n);
  const scripts = pkg.scripts || {};
  const codeFiles = own.filter((f) => CODE_EXT.test(f.rel) && f.data && !TEST_PATH.test(f.rel) && !SAMPLE_PATH.test(f.rel));
  const allCode = codeFiles.map((f) => text(f)).join('\n');

  const fwHit = FRONTEND_FW.find((x) => has(x[0]));
  const serverKey = Object.keys(SERVER_FW).find(has);
  const botKey = Object.keys(BOT_LIBS).find(has);
  const hasHttpCode = /\.listen\s*\(|http\.createServer|https\.createServer|createServer\(/.test(allCode);

  const nextExport = fwHit && fwHit[1] === 'next' && own.some((f) => /^next\.config\./.test(f.rel) && /output\s*:\s*['"]export['"]/.test(text(f)));
  let kind; let framework; let label; let outDir = '';

  const startLooksFrontend = /\b(vite|serve|react-scripts|webpack-dev-server|ng serve|parcel)\b/.test(scripts.start || '');
  if (fwHit && (fwHit[3] === 'ssr') && !nextExport) { kind = 'server'; framework = fwHit[1]; label = fwHit[2]; comp.isSsr = true; }
  else if (nextExport) { kind = 'static'; framework = 'next'; label = 'Next.js (static export)'; outDir = 'out'; }
  else if (fwHit && !(serverKey && scripts.start && !startLooksFrontend)) { kind = 'static'; framework = fwHit[1]; label = fwHit[2]; outDir = fwHit[4] || 'dist'; }
  else if (serverKey) { kind = 'server'; framework = serverKey; label = SERVER_FW[serverKey]; }
  else if (botKey) { kind = hasHttpCode ? 'server' : 'worker'; framework = botKey; label = BOT_LIBS[botKey]; }
  else if (UI_LIBS.some(has) && (scripts.build || has('webpack'))) { kind = 'static'; framework = 'webpack'; label = 'JavaScript front-end'; outDir = 'dist'; }
  else if (hasHttpCode) { kind = 'server'; framework = 'node'; label = 'Node.js app'; }
  else if (scripts.start || pkg.main) { kind = 'worker'; framework = 'node'; label = 'Node.js script'; }
  else { kind = 'none'; framework = 'node'; label = 'Node.js package'; }

  comp.lang = 'node'; comp.shape = kind; comp.framework = framework; comp.frameworkLabel = label;
  if (botKey) { comp.bot = BOT_LIBS[botKey]; }
  comp.deps = Object.keys(deps);

  // package manager + commands
  let manager = 'npm';
  for (const [lock, mgr] of lockfileToManager) if (own.some((f) => f.rel === lock)) { manager = mgr; break; }
  const hasLock = own.some((f) => ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'bun.lock'].includes(f.rel));
  if (!hasLock && ctx.allPaths.some((p) => ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'].includes(baseOf(p)) && !comp.dir)) { /* root lock covers workspaces */ }
  comp.packageManager = manager;
  comp.hasLockfile = hasLock;
  const run = (s) => (manager === 'npm' ? `npm run ${s}` : manager === 'yarn' ? `yarn ${s}` : manager === 'pnpm' ? `pnpm run ${s}` : `bun run ${s}`);
  const install = { npm: 'npm install', yarn: 'yarn install', pnpm: 'pnpm install', bun: 'bun install' }[manager];

  // entry file
  const entryCandidates = [pkg.main, 'server.js', 'index.js', 'app.js', 'main.js', 'bot.js', 'src/server.js', 'src/index.js', 'src/app.js', 'src/main.js', 'src/bot.js', 'server.ts', 'index.ts', 'src/index.ts', 'src/server.ts', 'src/main.ts', 'dist/index.js', 'dist/server.js', 'dist/main.js']
    .filter(Boolean).map((s) => String(s).replace(/^\.\//, ''));
  const entry = entryCandidates.find((c) => own.some((f) => f.rel === c)) || (pkg.main ? String(pkg.main) : '');
  comp.entry = entry;

  const cmds = { install, build: '', start: '', outputDir: outDir, root: comp.dir };
  if (scripts.build) cmds.build = run('build');
  if (kind === 'server' || kind === 'worker') {
    if (scripts.start) cmds.start = manager === 'npm' ? 'npm start' : manager === 'yarn' ? 'yarn start' : run('start');
    else if (entry && !/\.ts$/.test(entry)) cmds.start = `node ${entry}`;
    if (!scripts.start) {
      const guess = entry || 'server.js';
      comp.fixes = comp.fixes || [];
      comp.fixes.push({ file: path.posix.join(comp.dir, 'package.json'), text: `Add a start script so every host knows how to run it:\n"scripts": { "start": "node ${guess}" }` });
      ctx.warn({ id: 'no-start-script', level: 'warn', component: comp.id, title: 'No "start" script in package.json', detail: `Hosts run "npm start". ${entry ? `Add  "start": "node ${entry}"  to scripts.` : 'Add a start script that launches your main file.'} (The guide below uses ${cmds.start || 'node <your main file>'}.)`, files: [path.posix.join(comp.dir, 'package.json')] });
    }
    if (framework === 'next' && !cmds.build) cmds.build = run('build');
    if (kind === 'server' && !cmds.start) cmds.start = 'node server.js';
  }
  if (kind === 'static') {
    if (!cmds.build) cmds.build = run('build');
    // read overrides from the framework config
    const cfg = own.find((f) => /^vite\.config\.(js|mjs|cjs|ts)$/.test(f.rel));
    if (cfg) {
      const o = text(cfg).match(/outDir\s*:\s*['"]([^'"]+)['"]/); if (o) cmds.outputDir = o[1].replace(/^\.\//, '');
      const b = text(cfg).match(/\bbase\s*:\s*['"]([^'"]*)['"]/); if (b && b[1] !== '/' && b[1] !== '') comp.baseConfigured = b[1];
    }
    if (framework === 'angular') {
      const ng = own.find((f) => f.rel === 'angular.json');
      const op = ng && text(ng).match(/"outputPath"\s*:\s*"([^"]+)"/);
      if (op) cmds.outputDir = op[1]; else cmds.outputDir = 'dist/<project-name>';
      comp.notes = (comp.notes || []).concat('Angular puts the build in dist/<project-name>/browser (newer versions) or dist/<project-name>. Check after building.');
    }
    comp.spa = ROUTER_LIBS.some(has);
    comp.apiBaseEnv = true;
  }
  comp.commands = cmds;

  // node version
  const declared = (pkg.engines && pkg.engines.node) || clean(text(own.find((f) => f.rel === '.nvmrc') || own.find((f) => f.rel === '.node-version'))) || '';
  const major = String(declared).match(/^\s*v?(\d{2})(?:\.|\s|x|$)/);
  comp.runtime = { name: 'Node.js', declared: declared || '', suggested: major ? major[1] : '20' };

  // port / binding
  const listenRe = /\.listen\(\s*([^)]*)\)/g;
  let lm; const literal = []; const localBind = [];
  for (const f of codeFiles) {
    const t = text(f);
    while ((lm = listenRe.exec(t))) {
      const a = lm[1];
      if (/^\s*\d{2,5}\s*(,|$)/.test(a) && !/PORT/i.test(a)) literal.push(f.path);
      if (/['"](127\.0\.0\.1|localhost)['"]/.test(a)) localBind.push(f.path);
    }
  }
  for (const f of codeFiles) {
    const t = text(f);
    if (/\.listen\(/.test(t) && !/process\.env\.PORT/.test(t) && /\b(?:const|let|var)\s+PORT\s*=\s*\d{2,5}\b/.test(t)) literal.push(f.path);
  }
  const usesPortEnv = /process\.env\.PORT|process\.env\[['"]PORT['"]\]|\bPORT\b\s*[|?]/.test(allCode) || /\bport\b[^\n]{0,40}process\.env/i.test(allCode);
  comp.listensOnPortEnv = usesPortEnv;
  if (kind === 'server' && literal.length && !usesPortEnv) {
    ctx.warn({ id: 'hardcoded-port', level: 'warn', component: comp.id, title: 'Port is hard-coded', detail: 'Hosts tell your app which port to use through the PORT variable. Use  app.listen(process.env.PORT || 3000)  or the app will not be reachable.', files: [...new Set(literal)].slice(0, 3) });
  }
  if (kind === 'server' && localBind.length) {
    ctx.warn({ id: 'bind-localhost', level: 'warn', component: comp.id, title: 'Server listens only on localhost', detail: 'Hosted apps must listen on 0.0.0.0 (or leave the host argument out). Listening on 127.0.0.1/localhost makes the site unreachable from outside.', files: [...new Set(localBind)].slice(0, 3) });
  }
  const m = allCode.match(/process\.env\.PORT\s*(?:\|\||\?\?)\s*['"]?(\d{3,5})/) || allCode.match(/\.listen\(\s*(\d{3,5})\b/);
  comp.defaultPort = m ? Number(m[1]) : (kind === 'server' ? 3000 : 0);

  // capabilities / traits
  comp.websockets = has('socket.io') || has('ws') || has('socket.io-client') && kind === 'server';
  comp.scheduled = ['node-cron', 'node-schedule', 'agenda', 'bull', 'bullmq', 'cron'].some(has) || /setInterval\s*\(/.test(allCode);
  comp.headlessBrowser = ['puppeteer', 'puppeteer-core', 'playwright', 'playwright-core', 'whatsapp-web.js', 'chrome-aws-lambda', '@sparticuz/chromium'].filter(has);
  const persist = [];
  if (has('better-sqlite3') || has('sqlite3') || has('sqlite') || own.some((f) => /\.(sqlite3?|db)$/i.test(f.rel))) persist.push('SQLite database file');
  if (['lowdb', 'nedb', '@seald-io/nedb', 'quick.db', 'enmap', 'keyv'].some(has)) persist.push('file-based database');
  if (/multer\s*\(\s*\{[^}]*dest\s*:|diskStorage|\bfs(?:\.promises)?\.(?:writeFileSync|writeFile|appendFileSync)\(\s*[^,)]*\.(?:json|db|sqlite3?)\b/i.test(allCode)) persist.push('files written to local disk');
  comp.persistence = persist;
  if (kind === 'static') comp.scheduled = false;
  comp.alwaysOn = kind === 'worker' || comp.scheduled || !!botKey;
  comp.telegramWebhook = /setWebhook|webhookCallback|handleUpdate\(/.test(allCode);
  comp.telegramPolling = /\.launch\(|startPolling|polling\s*:\s*true|bot\.start\(/.test(allCode);
  comp.hasHttp = hasHttpCode || !!serverKey;
  comp.tsNeedsBuild = (has('typescript') || own.some((f) => f.rel === 'tsconfig.json')) && kind !== 'static';
  if (comp.tsNeedsBuild && scripts.build && kind === 'server' && !/dist|build|tsx?|ts-node/.test(scripts.start || '')) {
    comp.notes = (comp.notes || []).concat('TypeScript project: the host must run the build step before start (it is included in the commands below).');
  }
  comp.noLockfile = !hasLock && kind !== 'none';
  comp.pkgName = pkg.name || '';
  comp.integrations = [...new Set(comp.deps.map((d) => INTEGRATIONS[d]).filter(Boolean))];
  comp.services = [...new Set(comp.deps.map((d) => NODE_DB[d]).filter(Boolean))];
  comp.codeFiles = codeFiles; // internal, removed before returning
  comp.envUses = [];
  for (const f of codeFiles) {
    const isFront = kind === 'static' || /\.(jsx|tsx|vue|svelte)$/.test(f.rel);
    for (const u of jsEnvUses(text(f), false)) comp.envUses.push({ ...u, file: f.path, buildTime: u.buildTime || (isFront && (envKb.isPublicBuildVar(u.name))) });
  }
  if (kind === 'static') {
    for (const u of comp.envUses) if (envKb.isPublicBuildVar(u.name)) u.buildTime = true;
    const bad = [...new Set(comp.envUses.filter((u) => !envKb.isPublicBuildVar(u.name) && u.name !== 'NODE_ENV').map((u) => u.name))];
    if (bad.length) {
      ctx.warn({ id: 'frontend-env-prefix', level: 'warn', component: comp.id, title: 'Front-end reads variables the browser can never see', detail: `${bad.slice(0, 6).join(', ')} will be undefined in the built site. Only names starting with VITE_ (Vite), REACT_APP_ (Create React App) or NEXT_PUBLIC_ (Next.js) reach the browser. Rename them (and never put secrets there).`, files: [...new Set(comp.envUses.filter((u) => bad.includes(u.name)).map((u) => u.file))].slice(0, 3) });
    }
  }
  if (kind === 'server' && (has('express-rate-limit') || has('rate-limiter-flexible')) && !/trust proxy/.test(allCode)) {
    comp.fixes = comp.fixes || [];
    ctx.warn({ id: 'rate-limit-proxy', level: 'warn', component: comp.id, title: 'Rate limiting without "trust proxy"', detail: 'Hosts put a proxy in front of your app. Without  app.set("trust proxy", 1)  every visitor looks like the same IP, so one limit is shared by ALL users (or users get blocked together).', files: [] });
  }
  comp.pyBotOrWeb = null;
}

function analyzePython(comp, files, ctx) {
  const own = files.map((f) => ({ ...f, rel: comp.dir ? f.path.slice(comp.dir.length + 1) : f.path }));
  const deps = parsePyDeps(own);
  const has = (n) => deps.has(n);
  const codeFiles = own.filter((f) => /\.py$/i.test(f.rel) && f.data && !TEST_PATH.test(f.rel));
  const allCode = codeFiles.map((f) => text(f)).join('\n');
  comp.lang = 'python';
  comp.deps = [...deps];

  const botMap = { aiogram: 'aiogram', 'python-telegram-bot': 'python-telegram-bot', pyrogram: 'Pyrogram', telethon: 'Telethon', pytelegrambotapi: 'pyTelegramBotAPI', 'discord.py': 'discord.py', 'py-cord': 'Pycord', 'slack-bolt': 'Slack Bolt', 'slack-sdk': 'Slack SDK', 'nextcord': 'nextcord' };
  const botKey = Object.keys(botMap).find(has);
  const web = [['django', 'django', 'Django'], ['flask', 'flask', 'Flask'], ['fastapi', 'fastapi', 'FastAPI'], ['streamlit', 'streamlit', 'Streamlit'], ['gradio', 'gradio', 'Gradio'], ['sanic', 'sanic', 'Sanic'], ['quart', 'quart', 'Quart'], ['tornado', 'tornado', 'Tornado'], ['bottle', 'bottle', 'Bottle'], ['starlette', 'starlette', 'Starlette'], ['aiohttp', 'aiohttp', 'aiohttp']].find((x) => has(x[0]));
  const hasHttpCode = /\.run\(|run_app\(|uvicorn\.run|app\s*=\s*(Flask|FastAPI)\(|http\.server/.test(allCode);

  const fileToModule = (rel) => rel.replace(/\.py$/, '').replace(/\/__init__$/, '').replace(/\//g, '.');
  const findVar = (re) => {
    const order = ['app.py', 'main.py', 'wsgi.py', 'run.py', 'server.py', 'api.py', 'application.py', 'asgi.py'];
    const sorted = [...codeFiles].sort((a, b) => {
      const ia = order.indexOf(a.rel); const ib = order.indexOf(b.rel);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.rel.split('/').length - b.rel.split('/').length;
    });
    for (const f of sorted) { const m = text(f).match(re); if (m) return { file: f.rel, name: m[1] }; }
    return null;
  };

  let shape; let framework; let label; let start = ''; let entry = '';
  const main = ['main.py', 'bot.py', 'app.py', 'run.py', 'index.py', 'start.py', '__main__.py'].find((n) => own.some((f) => f.rel === n)) || '';
  if (web && web[1] === 'django') {
    shape = 'server'; framework = 'django'; label = 'Django';
    const wsgi = own.find((f) => /(^|\/)wsgi\.py$/.test(f.rel));
    const mod = wsgi ? fileToModule(wsgi.rel) : 'config.wsgi';
    start = `gunicorn ${mod}:application --bind 0.0.0.0:$PORT`;
    entry = wsgi ? wsgi.rel : '';
    if (!has('gunicorn')) ctx.warn({ id: 'missing-gunicorn', level: 'warn', component: comp.id, title: 'gunicorn is not in requirements', detail: 'Add a line  gunicorn  to requirements.txt. Hosts use it to run Django/Flask in production.', files: [] });
    comp.django = true;
  } else if (web && web[1] === 'flask') {
    shape = 'server'; framework = 'flask'; label = 'Flask';
    const v = findVar(/^\s*(\w+)\s*=\s*Flask\(/m);
    const factory = findVar(/^\s*def\s+(create_app)\s*\(/m);
    if (v) start = `gunicorn ${fileToModule(v.file)}:${v.name} --bind 0.0.0.0:$PORT`;
    else if (factory) start = `gunicorn "${fileToModule(factory.file)}:create_app()" --bind 0.0.0.0:$PORT`;
    else start = main ? `gunicorn ${fileToModule(main)}:app --bind 0.0.0.0:$PORT` : 'gunicorn app:app --bind 0.0.0.0:$PORT';
    entry = (v || factory || {}).file || main;
    if (!has('gunicorn')) ctx.warn({ id: 'missing-gunicorn', level: 'warn', component: comp.id, title: 'gunicorn is not in requirements', detail: 'Add a line  gunicorn  to requirements.txt. Hosts use it to run Flask in production (app.run() is only a development server).', files: [] });
    if (/\.run\(/.test(allCode) && !/host\s*=\s*['"]0\.0\.0\.0['"]/.test(allCode) && !has('gunicorn')) ctx.warn({ id: 'flask-dev-server', level: 'warn', component: comp.id, title: 'Flask development server only listens on localhost', detail: 'app.run() defaults to 127.0.0.1, which is unreachable once hosted. Use gunicorn (recommended) or app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000))).', files: [] });
  } else if (web && ['fastapi', 'starlette'].includes(web[1])) {
    shape = 'server'; framework = web[1]; label = web[2];
    const v = findVar(/^\s*(\w+)\s*=\s*(?:FastAPI|Starlette)\(/m);
    start = `uvicorn ${v ? fileToModule(v.file) : 'main'}:${v ? v.name : 'app'} --host 0.0.0.0 --port $PORT`;
    entry = v ? v.file : main;
    if (!has('uvicorn')) ctx.warn({ id: 'missing-uvicorn', level: 'warn', component: comp.id, title: 'uvicorn is not in requirements', detail: 'Add  uvicorn  to requirements.txt; hosts use it to run FastAPI.', files: [] });
  } else if (web && ['streamlit', 'gradio'].includes(web[1])) {
    shape = 'server'; framework = web[1]; label = web[2];
    const f = codeFiles.find((x) => new RegExp(`import ${web[1]}|from ${web[1]}`).test(text(x))) || { rel: main || 'app.py' };
    entry = f.rel;
    start = web[1] === 'streamlit' ? `streamlit run ${entry} --server.port $PORT --server.address 0.0.0.0` : `python ${entry}`;
  } else if (botKey && !(web && hasHttpCode)) {
    shape = 'worker'; framework = botKey; label = botMap[botKey]; entry = main; start = main ? `python ${main}` : '';
  } else if (web) {
    shape = 'server'; framework = web[1]; label = web[2]; entry = main; start = main ? `python ${main}` : '';
  } else if (main) {
    shape = hasHttpCode ? 'server' : 'worker'; framework = 'python'; label = 'Python app'; entry = main; start = `python ${main}`;
  } else { shape = 'none'; framework = 'python'; label = 'Python package'; }

  if (botKey) comp.bot = botMap[botKey];
  comp.shape = shape; comp.framework = framework; comp.frameworkLabel = label; comp.entry = entry;
  const hasReq = own.some((f) => /^requirements.*\.txt$/i.test(f.rel));
  const hasPyproject = own.some((f) => f.rel === 'pyproject.toml');
  const hasPipfile = own.some((f) => f.rel === 'Pipfile');
  const install = hasReq ? `pip install -r ${own.find((f) => f.rel === 'requirements.txt') ? 'requirements.txt' : own.find((f) => /^requirements.*\.txt$/i.test(f.rel)).rel}` : hasPipfile ? 'pip install pipenv && pipenv install --deploy' : hasPyproject ? 'pip install .' : 'pip install -r requirements.txt';
  comp.commands = { install, build: '', start, outputDir: '', root: comp.dir };
  if (!hasReq && !hasPyproject && !hasPipfile) ctx.warn({ id: 'no-requirements', level: 'warn', component: comp.id, title: 'No requirements.txt', detail: 'Hosts install Python packages from requirements.txt. Create one with  pip freeze > requirements.txt  before deploying.', files: [] });
  if (!start && shape !== 'none') ctx.warn({ id: 'no-entry', level: 'warn', component: comp.id, title: 'Could not find the main Python file', detail: 'Expected main.py, bot.py or app.py. Set the start command by hand on the host.', files: [] });

  // django extras
  if (comp.django) comp.commands.build = 'python manage.py collectstatic --noinput';

  // python version
  const rt = text(own.find((f) => f.rel === 'runtime.txt')).match(/python-(\d+\.\d+(?:\.\d+)?)/);
  const pv = clean(text(own.find((f) => f.rel === '.python-version')));
  const req = text(own.find((f) => f.rel === 'pyproject.toml')).match(/requires-python\s*=\s*["']([^"']+)["']/);
  const declared = (rt && rt[1]) || pv || (req && req[1]) || '';
  const pm = String(declared).match(/(\d+\.\d+)/);
  comp.runtime = { name: 'Python', declared, suggested: pm && /^\d/.test(String(declared).trim()) ? pm[1] : '3.12' };

  // port & traits
  comp.listensOnPortEnv = /(environ\.get|getenv|environ\[)\(?\s*['"]PORT['"]/.test(allCode) || /\$PORT/.test(start);
  comp.defaultPort = shape === 'server' ? 8000 : 0;
  comp.hasHttp = shape === 'server';
  comp.keepAlive = own.some((f) => /keep_alive\.py$/.test(f.rel));
  comp.websockets = has('flask-socketio') || has('websockets') || has('python-socketio');
  comp.scheduled = ['apscheduler', 'schedule', 'celery', 'rq'].some(has) || /\bschedule\.every|AsyncIOScheduler|BackgroundScheduler/.test(allCode);
  comp.headlessBrowser = ['selenium', 'playwright', 'pyppeteer', 'undetected-chromedriver'].filter(has);
  const persist = [];
  if (/import sqlite3|from sqlite3/.test(allCode) || own.some((f) => /\.(sqlite3?|db)$/i.test(f.rel))) persist.push('SQLite database file');
  if (/\bshelve\.open|pickle\.dump\(|json\.dump\([^)]*open\(/.test(allCode)) persist.push('files written to local disk');
  comp.persistence = persist;
  comp.alwaysOn = shape === 'worker' || comp.scheduled || !!botKey;
  comp.telegramWebhook = /set_webhook|setWebhook|webhook/i.test(allCode) && !!botKey;
  comp.telegramPolling = /run_polling|infinity_polling|start_polling|\.polling\(|executor\.start_polling|dp\.start_polling/.test(allCode);
  comp.integrations = [...new Set([...deps].map((d) => INTEGRATIONS[d]).filter(Boolean))];
  comp.services = [...new Set([...deps].map((d) => PY_DB[d]).filter(Boolean))];
  comp.codeFiles = codeFiles;
  comp.envUses = [];
  for (const f of codeFiles) for (const u of pyEnvUses(text(f))) comp.envUses.push({ ...u, file: f.path });
  if (comp.django) {
    comp.notes = (comp.notes || []).concat('Django needs ALLOWED_HOSTS (and CSRF_TRUSTED_ORIGINS) to include your live domain, and "python manage.py migrate" run once against the production database.');
  }
}

function analyzePhp(comp, files, ctx) {
  const own = files.map((f) => ({ ...f, rel: comp.dir ? f.path.slice(comp.dir.length + 1) : f.path }));
  const composer = own.find((f) => f.rel === 'composer.json');
  let cj = {};
  try { cj = JSON.parse(text(composer) || '{}'); } catch { /* ignore */ }
  const req = { ...(cj.require || {}), ...(cj['require-dev'] || {}) };
  const laravel = !!req['laravel/framework'];
  comp.lang = 'php'; comp.shape = 'server'; comp.framework = laravel ? 'laravel' : (req['symfony/framework-bundle'] ? 'symfony' : 'php'); comp.frameworkLabel = laravel ? 'Laravel' : (comp.framework === 'symfony' ? 'Symfony' : 'PHP');
  comp.deps = Object.keys(req);
  const docRoot = laravel || comp.framework === 'symfony' ? 'public' : '.';
  comp.docRoot = docRoot;
  comp.commands = {
    install: composer ? 'composer install --no-dev --optimize-autoloader' : '',
    build: '', start: `php -S 0.0.0.0:$PORT -t ${docRoot}`, outputDir: '', root: comp.dir,
  };
  comp.runtime = { name: 'PHP', declared: req.php || '', suggested: '8.2' };
  comp.listensOnPortEnv = true; comp.defaultPort = 8080; comp.hasHttp = true;
  comp.persistence = own.some((f) => /\.(sqlite3?|db)$/i.test(f.rel)) ? ['SQLite database file'] : [];
  comp.services = [];
  comp.integrations = [];
  const codeFiles = own.filter((f) => /\.php$/i.test(f.rel) && f.data && !TEST_PATH.test(f.rel) && !/^vendor\//.test(f.rel));
  comp.codeFiles = codeFiles;
  comp.envUses = [];
  for (const f of codeFiles) for (const u of phpEnvUses(text(f))) comp.envUses.push({ ...u, file: f.path });
  if (laravel) {
    comp.laravel = true;
    comp.notes = (comp.notes || []).concat('Laravel: the web root is the "public" folder, APP_KEY must be set (php artisan key:generate --show), and run "php artisan migrate --force" once.');
  }
  if (!comp.dir && !own.some((f) => f.rel === 'index.php' || f.rel === 'public/index.php')) ctx.warn({ id: 'php-no-index', level: 'warn', component: comp.id, title: 'No index.php found', detail: 'Expected index.php at the web root (public/index.php for Laravel).', files: [] });
}

function analyzeStatic(comp, files) {
  comp.lang = 'static'; comp.shape = 'static'; comp.framework = 'html'; comp.frameworkLabel = 'Static HTML site';
  comp.commands = { install: '', build: '', start: '', outputDir: comp.dir || '.', root: comp.dir };
  comp.deps = []; comp.services = []; comp.integrations = []; comp.persistence = []; comp.envUses = []; comp.codeFiles = [];
  comp.spa = false; comp.runtime = null;
  void files;
}

function analyzeDocker(comp) {
  comp.lang = 'docker'; comp.shape = 'server'; comp.framework = 'docker'; comp.frameworkLabel = 'Docker image';
  comp.commands = { install: '', build: '', start: '', outputDir: '', root: comp.dir };
  comp.deps = []; comp.services = []; comp.integrations = []; comp.persistence = []; comp.envUses = []; comp.codeFiles = [];
  comp.runtime = null; comp.hasHttp = true;
}

// ---------------------------------------------------------------- env assembly
function buildEnv(comp, exampleVars) {
  const byName = new Map();
  const get = (name) => {
    if (!byName.has(name)) byName.set(name, { name, uses: [], sources: new Set(), inExample: false, example: '', note: '' });
    return byName.get(name);
  };
  for (const u of comp.envUses) {
    if (envKb.isSystemVar(u.name)) continue;
    const e = get(u.name); e.uses.push(u); e.sources.add(u.file);
  }
  for (const v of exampleVars) {
    if (envKb.isSystemVar(v.name)) continue;
    const e = get(v.name); e.inExample = true; e.sources.add(v.file);
    if (!looksPlaceholder(v.value)) e.example = v.value;
    if (v.comment && !e.note) e.note = v.comment;
  }
  const platform = [];
  const out = [];
  for (const e of byName.values()) {
    if (envKb.isPlatformVar(e.name)) { platform.push(e.name); continue; }
    const kb = envKb.describe(e.name);
    const anyUse = e.uses.length > 0;
    const buildTime = e.uses.some((u) => u.buildTime) || (comp.shape === 'static' && envKb.isPublicBuildVar(e.name));
    const hasDefaultInCode = anyUse && e.uses.every((u) => u.def || u.guard) && !e.uses.some((u) => u.strict);
    let required;
    if (kb.optionalHint) required = false;
    else if (anyUse) required = e.uses.some((u) => u.strict || (!u.def && !u.guard));
    else required = !e.example; // only listed in .env.example
    let suggested = kb.defaultValue || '';
    if (!suggested && e.example && !kb.secret && e.example.length <= 80 && !looksSecretValue(e.example) && !/localhost|127\.0\.0\.1/.test(e.example)) suggested = e.example;
    const entry = {
      name: e.name,
      required,
      hasDefault: hasDefaultInCode,
      suggested,
      buildTime,
      public: envKb.isPublicBuildVar(e.name),
      onlyInExample: !anyUse,
      sources: [...e.sources].slice(0, 4),
      note: e.note,
      group: kb.group, type: kb.type, secret: !!kb.secret, title: kb.title, desc: kb.desc, how: kb.how,
      example: kb.example || '', generate: kb.generate || null, known: !!kb.known, leaks: !!kb.leaks,
    };
    out.push(entry);
  }
  const groupOrder = ['Database', 'Secrets', 'Login', 'Telegram', 'Discord', 'AI', 'Payments', 'Email', 'Storage', 'URLs', 'Other'];
  out.sort((a, b) => (b.required - a.required) || (groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group)) || a.name.localeCompare(b.name));
  return { env: out, platform: [...new Set(platform)].sort() };
}

// ---------------------------------------------------------------- main
function scanFiles(rawFiles, { zipName = '', skipped = [], totalEntries = 0 } = {}) {
  const warnings = [];
  const ctx = {
    allPaths: [],
    warn: (w) => warnings.push({ files: [], ...w }),
  };

  // strip GitHub-style single top folder
  const prefix = commonRoot(rawFiles.map((f) => f.path));
  const files = rawFiles.map((f) => ({ ...f, path: prefix ? f.path.slice(prefix.length) : f.path })).filter((f) => f.path);
  ctx.allPaths = files.map((f) => f.path);
  const paths = ctx.allPaths;

  const nodeModulesIncluded = rawFiles.some((f) => /(^|\/)node_modules\//.test(f.path));
  if (nodeModulesIncluded) warnings.push({ id: 'node-modules-included', level: 'info', title: 'node_modules is inside the ZIP', detail: 'You do not need to upload node_modules (or venv/__pycache__): the host installs packages itself. Leave it out to keep uploads small and fast.', files: [] });

  const dirs = findComponentDirs(paths);
  if (dirs.size === 0) {
    warnings.push({ id: 'nothing-found', level: 'error', title: 'No runnable project found', detail: 'I could not find package.json, requirements.txt, composer.json, index.html or a Dockerfile. Check that you zipped the project folder itself (not a folder containing only another zip).', files: [] });
  }

  // component skeletons, deepest dir first for file assignment
  const compDirs = [...dirs.keys()].sort((a, b) => b.length - a.length);
  const assign = (p) => compDirs.find((d) => d === '' || p === d || p.startsWith(d + '/'));
  const buckets = new Map(compDirs.map((d) => [d, []]));
  const unassigned = [];
  for (const f of files) {
    if (isIgnored(f.path)) continue;
    const d = assign(f.path);
    if (d === undefined) unassigned.push(f); else buckets.get(d).push(f);
  }

  const projectName = clean((files.find((f) => f.path === 'package.json') && (() => { try { return JSON.parse(text(files.find((f) => f.path === 'package.json'))).name; } catch { return ''; } })()) || zipName.replace(/\.zip$/i, '').replace(/^[0-9a-f]{6,}-/i, '') || 'project').slice(0, 60);

  const comps = [];
  for (const dir of [...dirs.keys()].sort()) {
    const lang = dirs.get(dir);
    const fs = buckets.get(dir) || [];
    const id = (dir ? dir.replace(/[^A-Za-z0-9]+/g, '-') : 'app').toLowerCase();
    const comp = { id, dir, name: dir ? baseOf(dir) : projectName, lang, notes: [], fixes: [] };
    if (lang === 'node' && fs.some((f) => /^requirements.*\.txt$/i.test(baseOf(f.path)) && dirOf(f.path) === dir)) {
      ctx.warn({ id: 'mixed-lang', level: 'info', component: id, title: 'Both Node and Python files here', detail: 'This folder has package.json and requirements.txt. It was scanned as Node.js; if the Python part is a separate service, put it in its own folder.', files: [] });
    }
    if (lang === 'node') analyzeNode(comp, fs, ctx);
    else if (lang === 'python') analyzePython(comp, fs, ctx);
    else if (lang === 'php') analyzePhp(comp, fs, ctx);
    else if (lang === 'static') analyzeStatic(comp, fs);
    else analyzeDocker(comp);
    // Dockerfile info
    const df = fs.find((f) => baseOf(f.path) === 'Dockerfile' && dirOf(f.path) === dir);
    if (df) {
      const t = text(df);
      const ex = t.match(/^\s*EXPOSE\s+(\d{2,5})/mi);
      comp.dockerfile = { path: df.path, expose: ex ? Number(ex[1]) : 0, from: (t.match(/^\s*FROM\s+(\S+)/mi) || [])[1] || '' };
    } else comp.dockerfile = null;
    comp._files = fs;
    comps.push(comp);
  }

  // wrapper detection: a root package.json that only orchestrates sub-projects
  const subComps = comps.filter((c) => c.dir);
  const rootComp = comps.find((c) => c.dir === '');
  let finalComps = comps;
  if (rootComp && rootComp.lang === 'node' && rootComp.shape === 'none' && subComps.length) {
    finalComps = subComps;
    warnings.push({ id: 'workspace-root', level: 'info', title: 'Root folder is only a wrapper', detail: 'The top-level package.json does not run anything itself; each sub-folder is deployed on its own.', files: [] });
  }
  finalComps = finalComps.filter((c) => c.shape !== 'none' || c.lang === 'static' || finalComps.length === 1);

  // ----- env files (examples) and committed .env
  const exampleByDir = new Map();
  const committed = [];
  for (const f of files) {
    if (isIgnored(f.path)) continue;
    if (ENV_EXAMPLE.test(f.path) && f.data) {
      const d = dirOf(f.path);
      if (!exampleByDir.has(d)) exampleByDir.set(d, []);
      for (const v of parseEnvText(text(f))) exampleByDir.get(d).push({ ...v, file: f.path });
    } else if (ENV_FILE.test(f.path) && f.data) {
      const vars = parseEnvText(text(f)).filter((v) => v.value && !looksPlaceholder(v.value));
      committed.push({ path: f.path, names: vars.map((v) => v.name), count: vars.length });
    }
  }
  if (committed.some((c) => c.count)) {
    const total = committed.reduce((n, c) => n + c.count, 0);
    warnings.push({
      id: 'env-committed', level: 'error', title: 'A real .env file is inside the ZIP',
      detail: `${total} variable value(s) are filled in. Do not upload or commit .env files: anyone with the ZIP/repo can read them. Delete the file from what you upload (it is NOT used by the host) and enter the values in the host's Environment settings instead. If this ZIP or repo was ever shared or public, treat those keys as leaked and regenerate them (names: ${committed.flatMap((c) => c.names).slice(0, 12).join(', ')}${total > 12 ? ', ...' : ''}).`,
      files: committed.filter((c) => c.count).map((c) => c.path).slice(0, 5),
    });
  }

  // ----- hard-coded secrets in code (never echo the value)
  const secretHits = new Map();
  for (const f of files) {
    if (isIgnored(f.path) || !f.data || !CODE_EXT.test(f.path) || TEST_PATH.test(f.path)) continue;
    const t = text(f);
    for (const [label, re] of SECRET_PATTERNS) if (re.test(t)) { if (!secretHits.has(label)) secretHits.set(label, []); secretHits.get(label).push(f.path); }
  }
  for (const [label, fl] of secretHits) {
    warnings.push({ id: 'hardcoded-secret', level: 'error', title: `Possible ${label} written in the code`, detail: 'Secrets must not live in source files. Move it to an environment variable, then regenerate/rotate the key because it has been in a file you shared.', files: fl.slice(0, 4) });
  }

  const big = files.filter((f) => !isIgnored(f.path) && f.size > 5 * 1024 * 1024).sort((a, b) => b.size - a.size);
  if (big.length) warnings.push({ id: 'large-files', level: 'info', title: `${big.length} large file(s) in the project`, detail: 'Files over 5MB (videos, big images, datasets) slow every deploy, may exceed GitHub\'s 25MB web-upload limit and can hit free-plan storage limits. Host them on a CDN/storage service instead.', files: big.slice(0, 3).map((f) => `${f.path} (${(f.size / 1048576).toFixed(1)}MB)`) });

  // ----- localhost URLs
  const localHits = [];
  for (const f of files) {
    if (isIgnored(f.path) || !f.data || !CODE_EXT.test(f.path) || TEST_PATH.test(f.path) || /vite\.config|webpack|next\.config|setupProxy/.test(f.path)) continue;
    if (/['"`]https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(text(f))) localHits.push(f.path);
  }
  if (localHits.length) warnings.push({ id: 'localhost-urls', level: 'warn', title: 'Addresses pointing to localhost in the code', detail: 'Anything that calls http://localhost... works only on your own computer. Replace with a variable (for example the backend URL) so it points at the live service. Ignore this if the URL is only a fallback default.', files: localHits.slice(0, 4) });

  // ----- per-component env + extra warnings
  const allVarsByName = new Map();
  for (const comp of finalComps) {
    let ex = [...(exampleByDir.get(comp.dir) || [])];
    comp.exampleCount = ex.length;
    comp._example = ex;
  }
  // project-level examples (root .env.example in a monorepo) go to the components that use them, else the first non-static one
  const rootExamples = exampleByDir.get('') || [];
  if (finalComps.length && !finalComps.some((c) => c.dir === '')) {
    const homeless = [];
    for (const v of rootExamples) {
      const owners = finalComps.filter((c) => c.envUses.some((u) => u.name === v.name));
      if (owners.length) owners.forEach((c) => c._example.push(v)); else homeless.push(v);
    }
    const home = finalComps.find((c) => c.shape !== 'static') || finalComps[0];
    home._example.push(...homeless);
  }
  for (const comp of finalComps) {
    const { env, platform } = buildEnv(comp, comp._example);
    comp.env = env; comp.platformVars = platform;
    for (const e of env) { if (!allVarsByName.has(e.name)) allVarsByName.set(e.name, []); allVarsByName.get(e.name).push(comp.id); }
    for (const e of env) {
      if (e.leaks) warnings.push({ id: 'public-secret', level: 'error', component: comp.id, title: `${e.name} would be visible to everyone`, detail: 'Variables starting with VITE_ / REACT_APP_ / NEXT_PUBLIC_ are baked into the website code and readable by every visitor. Never put secrets there: keep the secret on the backend and call the backend instead.', files: e.sources.slice(0, 2) });
    }
    if (comp.persistence && comp.persistence.length && comp.shape !== 'static') {
      warnings.push({ id: 'ephemeral-disk', level: 'warn', component: comp.id, title: `Data is kept on the local disk (${comp.persistence.join(', ')})`, detail: 'On most hosts (and on free plans always) the disk is wiped on every deploy and restart, so that data would disappear. Use a hosted database / Cloudinary-style storage, or a host with a persistent volume.', files: [] });
    }
    if (comp.headlessBrowser && comp.headlessBrowser.length) {
      warnings.push({ id: 'headless-browser', level: 'warn', component: comp.id, title: `Uses a real browser engine (${comp.headlessBrowser.join(', ')})`, detail: 'Needs Chromium plus roughly 500MB+ RAM. That does not fit free tiers and usually needs a Docker deploy or a paid plan with enough memory.', files: [] });
    }
    // does the server serve the built frontend?
    if (comp.lang === 'node' && comp.shape === 'server') {
      const serves = (comp.codeFiles || []).find((f) => /express\.static\([^)]*(dist|build)/.test(text(f)));
      const frontend = finalComps.find((c) => c !== comp && c.shape === 'static');
      if (serves && frontend) {
        comp.servesFrontend = frontend.id;
        warnings.push({ id: 'serves-frontend', level: 'info', component: comp.id, title: 'This server also serves the built frontend', detail: `The backend sends files from the "${frontend.name}" build folder. Either deploy the frontend as its own site (simplest), or make this service's build command build the frontend first so that folder exists.`, files: [serves.path] });
      }
    }
  }
  const noLock = finalComps.filter((c) => c.noLockfile);
  if (noLock.length) warnings.push({ id: 'no-lockfile', level: 'info', title: 'No lockfile (package-lock.json / yarn.lock)', detail: `Without a lockfile each deploy may install slightly different package versions. Run "npm install" once locally and include package-lock.json${noLock.length > 1 ? ' in each of: ' + noLock.map((c) => c.name).join(', ') : ''}.`, files: [] });
  // variables shared between services
  const shared = [...allVarsByName.entries()].filter(([, ids]) => ids.length > 1).map(([n, ids]) => ({ name: n, components: ids }));

  // services (databases) per component
  for (const comp of finalComps) {
    comp.serviceList = (comp.services || []).map((s) => ({ id: s, ...SERVICE_INFO[s] })).filter((s) => s.name);
  }

  // unsupported languages
  const exts = new Map();
  for (const p of paths) {
    if (isIgnored(p)) continue;
    const m = p.match(/(^|\/)(go\.mod|Gemfile|pom\.xml|build\.gradle(\.kts)?|Cargo\.toml|[^/]+\.csproj|mix\.exs)$/);
    if (m) exts.set(m[2].replace(/^[^.]+\.csproj$/, '.csproj'), p);
  }
  if (exts.size && !finalComps.some((c) => c.lang !== 'static' && c.lang !== 'docker')) {
    const labels = { 'go.mod': 'Go', Gemfile: 'Ruby', 'pom.xml': 'Java', 'build.gradle': 'Java/Kotlin', 'build.gradle.kts': 'Java/Kotlin', 'Cargo.toml': 'Rust', '.csproj': '.NET', 'mix.exs': 'Elixir' };
    const names = [...exts.keys()].map((k) => labels[k] || k);
    warnings.push({ id: 'other-language', level: 'warn', title: `${[...new Set(names)].join(', ')} project detected`, detail: 'The step-by-step guides here cover Node.js, Python, PHP and static sites in depth. For this language the safest route is a Dockerfile (the "Docker" option shows how to deploy one anywhere).', files: [...exts.values()].slice(0, 3) });
  }

  // ----- existing deploy configs
  const existing = {
    dockerfile: paths.some((p) => baseOf(p) === 'Dockerfile' && !isIgnored(p)),
    procfile: paths.some((p) => baseOf(p) === 'Procfile'),
    renderYaml: paths.includes('render.yaml'),
    vercelJson: paths.some((p) => baseOf(p) === 'vercel.json'),
    netlifyToml: paths.some((p) => baseOf(p) === 'netlify.toml'),
    flyToml: paths.some((p) => baseOf(p) === 'fly.toml'),
    dockerCompose: paths.some((p) => /(^|\/)(docker-)?compose\.ya?ml$/.test(p)),
    gitignore: paths.some((p) => p === '.gitignore'),
    githubWorkflow: paths.some((p) => /^\.github\/workflows\//.test(p)),
  };

  // clean internals
  const outComps = finalComps.map((c) => {
    const o = { ...c };
    delete o._files; delete o._example; delete o.codeFiles; delete o.envUses; delete o.pyBotOrWeb; delete o.services;
    o.deps = (c.deps || []).slice(0, 40);
    return o;
  });

  const lvl = { error: 0, warn: 1, info: 2 };
  warnings.sort((a, b) => lvl[a.level] - lvl[b.level]);

  return {
    projectName,
    fileCount: files.length,
    totalEntries,
    rootFolderStripped: !!prefix,
    skippedCount: skipped.length,
    components: outComps,
    shared,
    warnings,
    existing,
  };
}

module.exports = { scanFiles, wantRead, parseEnvText, jsEnvUses, pyEnvUses, commonRoot, ENV_FILE, ENV_EXAMPLE, isIgnored, TEST_PATH, SAMPLE_PATH, CODE_EXT };
