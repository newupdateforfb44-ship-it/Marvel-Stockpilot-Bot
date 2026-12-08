// worker/worker.js — isolated process runner, NOT the main API server
// Security note: for real multi-tenant prod, each project should run in its
// own container/VM. This worker is a service boundary; the actual sandboxing
// strategy (Docker, Firecracker, etc.) is an infra concern. Until that is in
// place, run ONE tenant per worker instance.
const express = require('express');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const PORT = parseInt(process.env.WORKER_PORT || '4000', 10);
const SECRET = process.env.WORKER_SECRET || '';
const STORAGE_ROOT =
  process.env.STORAGE_ROOT || path.join(__dirname, '..', 'backend', 'storage');

const procs = new Map(); // projectId -> { child, logs: [] }

function pushLog(projectId, line, stream = 'stdout') {
  const entry = procs.get(projectId);
  if (!entry) return;
  entry.logs.push({ ts: Date.now(), stream, line });
  if (entry.logs.length > 2000) entry.logs = entry.logs.slice(-1000);
}

function projectDir(id) {
  return path.join(STORAGE_ROOT, 'projects', id);
}

function start(payload) {
  const { projectId, startCommand, env } = payload;
  if (procs.has(projectId)) {
    return { ok: false, error: 'Already running' };
  }
  const cwd = projectDir(projectId);
  if (!fs.existsSync(cwd)) return { ok: false, error: 'Project dir missing' };

  const [cmd, ...args] = startCommand.split(' ');
  const child = spawn(cmd, args, {
    cwd,
    env: { ...process.env, ...(env || {}) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const entry = { child, logs: [], startedAt: Date.now() };
  procs.set(projectId, entry);
  pushLog(projectId, `▶ started: ${startCommand}`);

  child.stdout.on('data', (d) => pushLog(projectId, d.toString().trimEnd()));
  child.stderr.on('data', (d) => pushLog(projectId, d.toString().trimEnd(), 'stderr'));
  child.on('exit', (code) => {
    pushLog(projectId, `■ exited with code ${code}`);
    procs.delete(projectId);
  });

  return { ok: true, pid: child.pid };
}

function stop(projectId) {
  const entry = procs.get(projectId);
  if (!entry) return { ok: true, alreadyStopped: true };
  try {
    entry.child.kill('SIGTERM');
  } catch {}
  procs.delete(projectId);
  return { ok: true };
}

const app = express();
app.use(express.json({ limit: '2mb' }));

app.use((req, res, next) => {
  if (SECRET && req.header('X-Worker-Secret') !== SECRET) {
    return res.status(401).json({ ok: false, error: 'Bad secret' });
  }
  next();
});

app.post('/dispatch', (req, res) => {
  const { action } = req.body;
  try {
    let result = { ok: true };
    if (action === 'start' || action === 'restart') {
      if (action === 'restart') stop(req.body.projectId);
      result = start(req.body);
    } else if (action === 'stop') {
      result = stop(req.body.projectId);
    } else if (action === 'rebuild') {
      stop(req.body.projectId);
      result = { ok: true, note: 'rebuild: install deps manually or via container' };
    } else {
      result = { ok: false, error: 'Unknown action' };
    }
    res.json(result);
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('/logs/:projectId', (req, res) => {
  const entry = procs.get(req.params.projectId);
  res.json({ ok: true, logs: entry ? entry.logs : [] });
});

app.get('/health', (req, res) => res.json({ ok: true, service: 'stackpilot-worker' }));

app.listen(PORT, () => {
  console.log(`[worker] listening on :${PORT}`);
});

process.on('SIGTERM', () => {
  for (const [id] of procs) stop(id);
  process.exit(0);
});
