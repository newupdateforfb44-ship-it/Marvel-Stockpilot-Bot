// worker/worker.js — isolated process runner, NOT the main API server
// Security note: for real multi-tenant prod, each project should run in its
// own container/VM. This worker is a service boundary; the actual sandboxing
// strategy (Docker, Firecracker, etc.) is an infra concern. Until that is in
// place, run ONE tenant per worker instance.
//
// The worker has its OWN disk (separate Render service), so it pulls project
// files from the backend (BACKEND_URL + WORKER_SECRET) before each run.
const express = require('express');
const crypto = require('crypto');
const { spawn } = require('child_process');
const AdmZip = require('adm-zip');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;

const PORT = parseInt(process.env.PORT || process.env.WORKER_PORT || '4000', 10);
const SECRET = process.env.WORKER_SECRET || '';
const BACKEND_URL = (process.env.BACKEND_URL || '').replace(/\/+$/, '');
const STORAGE_ROOT =
  process.env.STORAGE_ROOT || path.join(__dirname, 'storage');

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
    const cwd = projectDir(projectId);
    pushLog(projectId, `⬇ installing: ${installCommand}`);
    const child = spawn(parsed.cmd, parsed.args, {
      cwd,
      env: buildEnv(env, cwd),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.on('error', (err) => reject(new Error(`install failed to spawn: ${err.message}`)));
    child.stdout.on('data', (d) => pushLog(projectId, d.toString().trimEnd()));
    child.stderr.on('data', (d) => pushLog(projectId, d.toString().trimEnd(), 'stderr'));
    const timer = setTimeout(() => child.kill('SIGKILL'), 10 * 60 * 1000);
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

  const child = spawn(cmd, args, {
    cwd,
    env: buildEnv(env, cwd),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const entry = { child, startedAt: Date.now() };
  procs.set(projectId, entry);
  pushLog(projectId, `▶ started: ${startCommand}`);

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

app.get('/logs/:projectId', (req, res) => {
  if (!validId(req.params.projectId)) return res.status(400).json({ ok: false, logs: [] });
  res.json({
    ok: true,
    running: procs.has(req.params.projectId),
    logs: logs.get(req.params.projectId) || [],
  });
});

app.listen(PORT, () => {
  console.log(`[worker] listening on :${PORT}`);
});

process.on('SIGTERM', async () => {
  await Promise.all([...procs.keys()].map((id) => stop(id)));
  process.exit(0);
});
