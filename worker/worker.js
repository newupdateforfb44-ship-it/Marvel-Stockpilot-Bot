// worker/worker.js — runs users' bots; NOT the main API server
//
// Two runners:
//  • RUNNER=process (default): each bot is a child process with a scrubbed env
//    and a memory cap. NOT a security boundary — run ONE tenant per worker.
//  • RUNNER=docker: each bot runs in its own container (memory/CPU/pids caps,
//    all capabilities dropped, no new privileges, non-root, only its own folder
//    mounted). Needs Docker on the worker host (a VPS) — Render can't do this.
//
// The worker has its OWN disk (separate service), so it pulls project files
// from the backend (BACKEND_URL + WORKER_SECRET) before each run.
const express = require('express');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const AdmZip = require('adm-zip');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;

const PORT = parseInt(process.env.PORT || process.env.WORKER_PORT || '4000', 10);
const SECRET = process.env.WORKER_SECRET || '';
const BACKEND_URL = (process.env.BACKEND_URL || '').replace(/\/+$/, '');
const STORAGE_ROOT =
  process.env.STORAGE_ROOT || path.join(__dirname, 'storage');
const RUNNER = process.env.RUNNER === 'docker' ? 'docker' : 'process';
const MEM_MB = Math.max(64, parseInt(process.env.BOT_MAX_MEMORY_MB || '256', 10) || 256);
const CPUS = process.env.BOT_CPUS || '0.5';
const NODE_IMAGE = process.env.NODE_IMAGE || 'node:20-slim';
const PYTHON_IMAGE = process.env.PYTHON_IMAGE || 'python:3.12-slim';
const os = require('os');

// Fail closed: never run unauthenticated (it executes user code).
if (!SECRET) {
  console.error('[worker] WORKER_SECRET is not set — refusing to start');
  process.exit(1);
}

const ALLOWED_COMMANDS = new Set(['node', 'npm', 'npx', 'python', 'python3', 'pip', 'pip3']);
// User-supplied env must never override these (PATH hijack, preload injection, worker secrets)
const BLOCKED_ENV = /^(PATH|HOME|NODE_OPTIONS|NODE_PATH|LD_.*|DYLD_.*|PYTHONPATH|PYTHONSTARTUP|WORKER_.*|BACKEND_URL|STORAGE_ROOT|PORT)$/i;

const procs = new Map(); // projectId -> { child, startedAt }
const logs = new Map();  // projectId -> [{ts, stream, line}] — survives process exit
const busy = new Set();  // projectIds with a sync/install in flight

function validId(id) {
  return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id);
}

function pushLog(projectId, line, stream = 'stdout') {
  let arr = logs.get(projectId);
  if (!arr) {
    arr = [];
    logs.set(projectId, arr);
  }
  for (const l of String(line).split('\n')) {
    arr.push({ ts: Date.now(), stream, line: l });
  }
  if (arr.length > 2000) logs.set(projectId, arr.slice(-1000));
}

function projectDir(id) {
  return path.join(STORAGE_ROOT, 'projects', id);
}

// "node index.js --flag 'a b'" -> ['node','index.js','--flag','a b']  (no shell)
function tokenize(cmd) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(cmd || ''))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

function parseCommand(cmdStr) {
  const [cmd, ...args] = tokenize(cmdStr);
  if (!cmd) throw new Error('Empty command');
  if (!ALLOWED_COMMANDS.has(cmd)) {
    throw new Error(`Command not allowed: ${cmd} (allowed: ${[...ALLOWED_COMMANDS].join(', ')})`);
  }
  return { cmd, args };
}

function buildEnv(userEnv, cwd) {
  const clean = {};
  for (const [k, v] of Object.entries(userEnv || {})) {
    if (typeof v === 'string' && !BLOCKED_ENV.test(k)) clean[k] = v;
  }
  // Deliberately NOT spreading process.env: it holds WORKER_SECRET etc.
  return {
    PATH: process.env.PATH,
    HOME: cwd,
    LANG: process.env.LANG || 'C.UTF-8',
    NODE_ENV: 'production',
    // Debian/Ubuntu Pythons refuse system-wide pip ("externally-managed-environment").
    // HOME is the project folder, so --user installs land inside it, per project.
    PIP_USER: '1',
    PIP_BREAK_SYSTEM_PACKAGES: '1',
    PIP_DISABLE_PIP_VERSION_CHECK: '1',
    PYTHONUNBUFFERED: '1',
    // keep one runaway bot from eating the whole worker's RAM
    NODE_OPTIONS: `--max-old-space-size=${Math.floor(MEM_MB * 0.8)}`,
    ...clean,
  };
}

// ---- pull project files from the backend ----
async function syncFromBackend(projectId) {
  if (!BACKEND_URL) throw new Error('BACKEND_URL not configured on worker');
  const res = await fetch(`${BACKEND_URL}/internal/projects/${projectId}/archive`, {
    headers: { 'X-Worker-Secret': SECRET },
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`Backend archive fetch failed (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  const zip = new AdmZip(buf);
  const base = path.resolve(projectDir(projectId));
  await fsp.mkdir(base, { recursive: true });
  for (const e of zip.getEntries()) {
    if (e.isDirectory) continue;
    const target = path.resolve(base, e.entryName);
    if (!target.startsWith(base + path.sep)) throw new Error('Unsafe path in archive');
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.writeFile(target, e.getData());
  }
}

// ---- spawn helpers (process or docker) ----
const imageFor = (cmd) => (['python', 'python3', 'pip', 'pip3'].includes(cmd) ? PYTHON_IMAGE : NODE_IMAGE);
const containerName = (projectId, install) => `sp-${install ? 'inst-' : ''}${projectId}`;

// Returns { child, cleanup }
function launch(projectId, cmd, args, userEnv, { install = false } = {}) {
  const cwd = projectDir(projectId);
  const env = buildEnv(userEnv, cwd);

  if (RUNNER === 'process') {
    return {
      child: spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }),
      cleanup: () => {},
    };
  }

  // docker: secrets go through a private env-file, not the command line (visible in `ps`)
  const envFile = path.join(os.tmpdir(), `sp-${crypto.randomBytes(8).toString('hex')}.env`);
  const lines = Object.entries(env)
    .filter(([k, v]) => k !== 'PATH' && k !== 'HOME' && typeof v === 'string' && !/[\r\n]/.test(v))
    .map(([k, v]) => `${k}=${v}`);
  fs.writeFileSync(envFile, lines.join('\n'), { mode: 0o600 });
  const mem = install ? Math.max(MEM_MB, 512) : MEM_MB;
  const uid = typeof process.getuid === 'function' ? process.getuid() : 1000;
  const gid = typeof process.getgid === 'function' ? process.getgid() : 1000;
  const dockerArgs = [
    'run', '--rm',
    '--name', containerName(projectId, install),
    '--memory', `${mem}m`, '--memory-swap', `${mem}m`,
    '--cpus', String(CPUS),
    '--pids-limit', '256',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--user', `${uid}:${gid}`,
    '-e', 'HOME=/tmp',
    '--env-file', envFile,
    '-v', `${path.resolve(cwd)}:/app`,
    '-w', '/app',
    imageFor(cmd), cmd, ...args,
  ];
  const child = spawn('docker', dockerArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
  const cleanup = () => fs.rm(envFile, { force: true }, () => {});
  setTimeout(cleanup, 10000).unref(); // docker has read it by then
  child.on('exit', cleanup);
  return { child, cleanup };
}

// ---- install dependencies (async; progress goes to logs) ----
function runInstall(projectId, installCommand, env) {
  return new Promise((resolve, reject) => {
    if (!installCommand) return resolve();
    let parsed;
    try {
      parsed = parseCommand(installCommand);
    } catch (e) {
      return reject(e);
    }
    pushLog(projectId, `⬇ installing: ${installCommand}`);
    const { child } = launch(projectId, parsed.cmd, parsed.args, env, { install: true });
    child.on('error', (err) => reject(new Error(`install failed to spawn: ${err.message}`)));
    child.stdout.on('data', (d) => pushLog(projectId, d.toString().trimEnd()));
    child.stderr.on('data', (d) => pushLog(projectId, d.toString().trimEnd(), 'stderr'));
    const timer = setTimeout(() => {
      if (RUNNER === 'docker') execFile('docker', ['rm', '-f', containerName(projectId, true)], () => {});
      child.kill('SIGKILL');
    }, 10 * 60 * 1000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`install exited with code ${code}`));
    });
  });
}

function spawnProject(projectId, startCommand, env) {
  const cwd = projectDir(projectId);
  if (!fs.existsSync(cwd)) throw new Error('Project dir missing');
  const { cmd, args } = parseCommand(startCommand);

  const { child } = launch(projectId, cmd, args, env);
  const entry = { child, startedAt: Date.now(), stats: null, prevCpu: null };
  procs.set(projectId, entry);
  pushLog(projectId, `▶ started${RUNNER === 'docker' ? ' (container)' : ''}: ${startCommand}`);

  // Without this, a missing binary emits an unhandled 'error' and kills the worker.
  child.on('error', (err) => {
    pushLog(projectId, `✖ failed to start: ${err.message}`, 'stderr');
    if (procs.get(projectId) === entry) procs.delete(projectId);
  });
  child.stdout.on('data', (d) => pushLog(projectId, d.toString().trimEnd()));
  child.stderr.on('data', (d) => pushLog(projectId, d.toString().trimEnd(), 'stderr'));
  child.on('exit', (code, signal) => {
    pushLog(projectId, `■ exited with ${signal ? 'signal ' + signal : 'code ' + code}`);
    // Only clear OUR entry — after a restart the map holds the new process.
    if (procs.get(projectId) === entry) procs.delete(projectId);
  });
  return child.pid;
}

// Resolves once the process has actually exited (SIGKILL after 5s).
function stop(projectId) {
  const entry = procs.get(projectId);
  if (!entry) return Promise.resolve({ ok: true, alreadyStopped: true });
  return new Promise((resolve) => {
    const { child } = entry;
    const killer = setTimeout(() => {
      if (RUNNER === 'docker') execFile('docker', ['rm', '-f', containerName(projectId, false)], () => {});
      try { child.kill('SIGKILL'); } catch {}
    }, 5000);
    child.once('exit', () => {
      clearTimeout(killer);
      resolve({ ok: true });
    });
    try {
      child.kill('SIGTERM');
    } catch {
      clearTimeout(killer);
      resolve({ ok: true });
    }
  });
}

async function deploy(payload, { forceInstall }) {
  const { projectId, startCommand, installCommand, env } = payload;
  await syncFromBackend(projectId);
  const marker = path.join(projectDir(projectId), '.sp_installed');
  if (forceInstall || !fs.existsSync(marker)) {
    await runInstall(projectId, installCommand, env);
    await fsp.writeFile(marker, new Date().toISOString());
  }
  spawnProject(projectId, startCommand, env);
}

// ---- live CPU / RAM ----
function parseCpuTime(t) {
  // [[dd-]hh:]mm:ss[.xx]
  let days = 0;
  if (t.includes('-')) {
    const [d, rest] = t.split('-');
    days = Number(d) || 0;
    t = rest;
  }
  const parts = t.split(':').map(Number);
  let sec = 0;
  for (const p of parts) sec = sec * 60 + (Number.isFinite(p) ? p : 0);
  return days * 86400 + sec;
}

function psTable() {
  return new Promise((resolve) => {
    execFile('ps', ['-eo', 'pid=,ppid=,rss=,time='], { timeout: 5000 }, (err, out) => {
      if (err) return resolve(null);
      const rows = new Map();
      for (const line of out.split('\n')) {
        const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)$/);
        if (m) rows.set(Number(m[1]), { ppid: Number(m[2]), rssKb: Number(m[3]), cpuSec: parseCpuTime(m[4]) });
      }
      resolve(rows);
    });
  });
}

// ps only reports whole seconds of CPU time; /proc gives 10ms resolution (Linux)
const CLK_TCK = 100;
function procCpuSec(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const f = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    return (Number(f[11]) + Number(f[12])) / CLK_TCK;
  } catch {
    return null;
  }
}

function sumTree(rows, rootPid) {
  let rssKb = 0;
  let cpuSec = 0;
  const kids = new Map();
  for (const [pid, r] of rows) {
    if (!kids.has(r.ppid)) kids.set(r.ppid, []);
    kids.get(r.ppid).push(pid);
  }
  const stack = [rootPid];
  const seen = new Set();
  while (stack.length) {
    const pid = stack.pop();
    if (seen.has(pid)) continue;
    seen.add(pid);
    const r = rows.get(pid);
    if (r) {
      rssKb += r.rssKb;
      const fine = procCpuSec(pid);
      cpuSec += fine == null ? r.cpuSec : fine;
    }
    for (const k of kids.get(pid) || []) stack.push(k);
  }
  return { memMb: rssKb / 1024, cpuSec };
}

function dockerStats(name) {
  return new Promise((resolve) => {
    execFile('docker', ['stats', '--no-stream', '--format', '{{.CPUPerc}}|{{.MemUsage}}', name], { timeout: 8000 }, (err, out) => {
      if (err) return resolve(null);
      const [cpu, mem] = out.trim().split('|');
      const memStr = (mem || '').split('/')[0].trim();
      const num = parseFloat(memStr) || 0;
      const memMb = /GiB/i.test(memStr) ? num * 1024 : /KiB/i.test(memStr) ? num / 1024 : num;
      resolve({ cpuPercent: parseFloat(cpu) || 0, memMb });
    });
  });
}

async function sampleStats() {
  if (!procs.size) return;
  const now = Date.now();
  const table = RUNNER === 'process' ? await psTable() : null;
  for (const [id, entry] of procs) {
    try {
      let cpuPercent = null;
      let memMb = null;
      if (RUNNER === 'docker') {
        const d = await dockerStats(containerName(id, false));
        if (d) ({ cpuPercent, memMb } = d);
      } else if (table && entry.child.pid) {
        const t = sumTree(table, entry.child.pid);
        memMb = t.memMb;
        if (entry.prevCpu) {
          const dWall = (now - entry.prevCpu.ts) / 1000;
          if (dWall > 0) cpuPercent = Math.max(0, ((t.cpuSec - entry.prevCpu.cpuSec) / dWall) * 100);
        }
        entry.prevCpu = { cpuSec: t.cpuSec, ts: now };
      }
      entry.stats = {
        cpuPercent: cpuPercent == null ? null : Math.round(cpuPercent * 10) / 10,
        memMb: memMb == null ? null : Math.round(memMb * 10) / 10,
        limitMb: MEM_MB,
        uptimeSec: Math.floor((now - entry.startedAt) / 1000),
        sampledAt: now,
      };
    } catch {
      /* sampling is best-effort */
    }
  }
}
setInterval(() => sampleStats().catch(() => {}), 5000).unref();

// In docker mode, containers can outlive a crashed worker. Clear leftovers on boot;
// the backend's monitor then restarts the bots that should be running.
if (RUNNER === 'docker') {
  execFile('docker', ['ps', '-aq', '--filter', 'name=^sp-'], (err, out) => {
    const ids = (out || '').split('\n').filter(Boolean);
    if (!err && ids.length) execFile('docker', ['rm', '-f', ...ids], () => console.log(`[worker] removed ${ids.length} stale container(s)`));
  });
}

const app = express();
app.use(express.json({ limit: '2mb' }));

app.get('/health', (req, res) => res.json({ ok: true, service: 'stackpilot-worker' }));

// constant-time secret check (health stays open for Render's health check)
app.use((req, res, next) => {
  const given = req.header('X-Worker-Secret') || '';
  const a = Buffer.from(given);
  const b = Buffer.from(SECRET);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ ok: false, error: 'Bad secret' });
  }
  next();
});

app.post('/dispatch', async (req, res) => {
  const { action, projectId } = req.body || {};
  if (!validId(projectId)) return res.status(400).json({ ok: false, error: 'Bad projectId' });
  try {
    if (action === 'stop') return res.json(await stop(projectId));

    if (action === 'remove') {
      await stop(projectId);
      logs.delete(projectId);
      await fsp.rm(projectDir(projectId), { recursive: true, force: true });
      return res.json({ ok: true });
    }

    if (action === 'start' || action === 'restart' || action === 'rebuild') {
      if (action === 'start' && procs.has(projectId)) {
        return res.json({ ok: false, error: 'Already running' });
      }
      if (busy.has(projectId)) {
        return res.json({ ok: false, error: 'A deploy is already in progress' });
      }
      // Validate the commands up-front so the user gets an immediate error
      parseCommand(req.body.startCommand);
      if (req.body.installCommand) parseCommand(req.body.installCommand);

      busy.add(projectId);
      if (action !== 'start') await stop(projectId);
      // Respond now; installs can take minutes. Progress + errors land in /logs.
      deploy(req.body, { forceInstall: action === 'rebuild' })
        .catch((e) => pushLog(projectId, `✖ deploy failed: ${e.message}`, 'stderr'))
        .finally(() => busy.delete(projectId));
      return res.json({ ok: true, accepted: true });
    }

    res.status(400).json({ ok: false, error: 'Unknown action' });
  } catch (e) {
    busy.delete(projectId);
    res.status(400).json({ ok: false, error: e.message });
  }
});

app.get('/stats/:projectId', (req, res) => {
  if (!validId(req.params.projectId)) return res.status(400).json({ ok: false });
  const entry = procs.get(req.params.projectId);
  res.json({ ok: true, stats: entry ? entry.stats || { limitMb: MEM_MB, uptimeSec: Math.floor((Date.now() - entry.startedAt) / 1000) } : null });
});

app.get('/logs/:projectId', (req, res) => {
  if (!validId(req.params.projectId)) return res.status(400).json({ ok: false, logs: [] });
  res.json({
    ok: true,
    running: procs.has(req.params.projectId),
    deploying: busy.has(req.params.projectId),
    logs: logs.get(req.params.projectId) || [],
  });
});

app.listen(PORT, () => {
  console.log(`[worker] listening on :${PORT} (runner: ${RUNNER})`);
});

process.on('SIGTERM', async () => {
  await Promise.all([...procs.keys()].map((id) => stop(id)));
  process.exit(0);
});

// exported for tests only (the file is normally run directly)
if (require.main !== module) {
  module.exports = { parseCpuTime, tokenize, parseCommand, buildEnv, sumTree, psTable, spawnProject, stop, procs, logs, sampleStats, STORAGE_ROOT };
}
