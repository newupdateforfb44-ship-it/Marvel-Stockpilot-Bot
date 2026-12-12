// routes/hosting.routes.js
const express = require('express');
const multer = require('multer');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const projectSvc = require('../services/projectService');
const zipSvc = require('../services/zipService');
const detectSvc = require('../services/detectService');
const storage = require('../services/storageService');
const worker = require('../services/workerClient');
const { requireBotSlot } = require('../middleware/planGuard');
const planSvc = require('../services/planService');
const backupSvc = require('../services/backupService');
const templates = require('../services/templates');
const lifecycle = require('../services/lifecycleService');
const deploySvc = require('../services/deployService');
const github = require('../services/githubImport');
const tgApi = require('../services/telegramApi');
const env = require('../config/env');
const { sensitiveLimiter } = require('../middleware/rateLimit');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: zipSvc.MAX_ZIP_SIZE },
});

router.use(telegramAuth);

// Align the stored status with what the worker is actually doing.
async function reconcile(p) {
  if (!['running', 'deploying', 'crashed'].includes(p.status)) return p;
  const info = await worker.getInfo(p.id);
  if (!info) return p; // worker unreachable — don't guess
  const actual = info.running ? 'running' : info.deploying ? 'deploying' : 'crashed';
  return actual === p.status ? p : projectSvc.updateProject(p.id, { status: actual });
}

// Starter templates for the create form
router.get('/templates', (req, res) => {
  res.json({ ok: true, templates: templates.list() });
});

// List projects
router.get('/projects', async (req, res) => {
  const list = await projectSvc.listProjects(req.user.id);
  const projects = await Promise.all(list.map((p) => reconcile(p).catch(() => p)));
  res.json({ ok: true, projects });
});

// Create blank project
router.post('/projects', requireBotSlot, async (req, res) => {
  try {
    const p = await projectSvc.createProject(req.user.id, req.body);
    res.json({ ok: true, project: p });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Get project + file tree + env keys (no values)
router.get('/projects/:id', async (req, res) => {
  try {
    let p = await projectSvc.assertOwner(req.params.id, req.user.id);
    p = await reconcile(p);
    const tree = await storage.listTree(p.id, '.');
    const env = await projectSvc.getEnv(p.id);
    const plan = await planSvc.getUserPlan(req.user.id);
    res.json({
      ok: true,
      project: p,
      tree,
      envKeys: Object.keys(env),
      limits: { maxBackups: plan.maxBackups, scheduledRestart: plan.scheduledRestart, plan: plan.name },
    });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Update settings (name / commands / runtime)
router.patch('/projects/:id', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    const patch = projectSvc.cleanSettings(req.body || {});
    if (patch.scheduledRestartHours > 0) {
      const plan = await planSvc.getUserPlan(req.user.id);
      if (!plan.scheduledRestart) throw new Error('Scheduled restart is a Pro feature');
    }
    // turning auto-restart back on starts a fresh crash window
    const updated = await projectSvc.updateProject(p.id, patch);
    res.json({ ok: true, project: updated });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Upload ZIP
router.post('/projects/:id/upload', upload.single('file'), async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    if (!req.file) return res.status(400).json({ ok: false, error: 'No file' });
    await zipSvc.extractZip(p.id, req.file.buffer);
    const detected = await detectSvc.detect(p.id);
    const updated = await projectSvc.updateProject(p.id, {
      ...detected,
      lastDeployedAt: new Date().toISOString(),
    });
    await deploySvc.record(p.id, { source: 'zip', note: req.file.originalname || 'uploaded zip' });
    res.json({ ok: true, project: updated, detected });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Read file
router.get('/projects/:id/files', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    const content = await storage.readFile(p.id, req.query.path);
    res.json({ ok: true, content });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Write file
router.put('/projects/:id/files', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    await storage.writeFile(p.id, req.body.path, req.body.content ?? '');
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Delete file/folder
router.delete('/projects/:id/files', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    await storage.deletePath(p.id, req.query.path);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Move/rename
router.post('/projects/:id/files/move', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    await storage.movePath(p.id, req.body.from, req.body.to);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Env vars — set (names + values), GET returns only keys
router.post('/projects/:id/env', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    const envObj = req.body.env && typeof req.body.env === 'object' ? req.body.env : {};
    // basic validation: string keys, string values
    // Stored values are never sent to the browser, so the form submits '' for
    // untouched keys. Keep the stored value in that case instead of wiping it.
    const existing = await projectSvc.getEnv(p.id);
    const clean = {};
    for (const [k, v] of Object.entries(envObj)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,99}$/.test(k) || typeof v !== 'string') continue;
      clean[k] = v === '' && existing[k] !== undefined ? existing[k] : v;
    }
    await projectSvc.setEnv(p.id, clean);
    res.json({ ok: true, envKeys: Object.keys(clean) });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Lifecycle: start / stop / restart / rebuild
router.post('/projects/:id/:action(start|stop|restart|rebuild)', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    const action = req.params.action;
    const result = await lifecycle.run(p, action);

    // Don't pretend it worked: if the worker is down / not configured / refused,
    // leave the project's status alone and tell the client.
    if (!result.ok) {
      return res.status(502).json({
        ok: false,
        error: result.error || 'Worker failed to run the action',
      });
    }

    // Starts are async on the worker (install may take minutes); the status is
    // promoted to 'running' by reconcile() once the process is really up.
    const nextStatus = {
      start: 'deploying',
      stop: 'stopped',
      restart: 'deploying',
      rebuild: 'deploying',
    }[action];

    const patch = { status: nextStatus };
    if (action !== 'stop') patch.autoRestart = true; // a manual start/restart re-arms auto-restart
    if (action !== 'stop') patch.lastStartedAt = new Date().toISOString();
    if (action === 'restart') patch.restartCount = (p.restartCount || 0) + 1;
    if (action === 'rebuild') patch.lastDeployedAt = new Date().toISOString();

    const updated = await projectSvc.updateProject(p.id, patch);
    res.json({ ok: true, project: updated, worker: result });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// ---- Import / pull from GitHub (replaces the project's files) ----
router.post('/projects/:id/github', sensitiveLimiter, async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    const body = req.body || {};
    const repoInput = body.repo || (p.github && `${p.github.repo}`);
    const branchInput = body.branch !== undefined ? body.branch : p.github && p.github.branch;
    const target = github.parseRepo(repoInput, branchInput);
    const token = typeof body.token === 'string' && body.token.trim() ? body.token.trim() : '';

    const zipBuf = await github.download(target, token);
    await deploySvc.replaceFiles(p.id, zipBuf, { stripRoot: true });
    const detected = await detectSvc.detect(p.id);
    const updated = await projectSvc.updateProject(p.id, {
      ...detected,
      github: { repo: `${target.owner}/${target.repo}`, branch: target.ref },
      lastDeployedAt: new Date().toISOString(),
    });
    await deploySvc.record(p.id, {
      source: 'github',
      note: `${target.owner}/${target.repo}${target.ref ? '@' + target.ref : ''}`,
    });
    res.json({ ok: true, project: updated, detected });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// ---- Deploy history + one-tap rollback ----
router.get('/projects/:id/deployments', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    res.json({ ok: true, deployments: await deploySvc.list(p.id) });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

router.post('/projects/:id/deployments/:depId/rollback', async (req, res) => {
  try {
    let p = await projectSvc.assertOwner(req.params.id, req.user.id);
    await deploySvc.rollback(p.id, req.params.depId);
    let restarted = false;
    if (p.status === 'running' || p.status === 'deploying') {
      const r = await lifecycle.run(p, 'restart');
      if (r.ok) {
        p = await projectSvc.updateProject(p.id, { status: 'deploying', lastStartedAt: new Date().toISOString() });
        restarted = true;
      }
    }
    res.json({ ok: true, restarted, project: p });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// ---- Bot token check ----
router.post('/projects/:id/env/check', sensitiveLimiter, async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    const key = String((req.body && req.body.key) || '');
    const typed = req.body && typeof req.body.value === 'string' ? req.body.value.trim() : '';
    const stored = (await projectSvc.getEnv(p.id))[key];
    const token = typed || stored || '';
    if (!token) throw new Error('No value to check. Type the token first.');
    if (!/^\d{5,15}:[A-Za-z0-9_-]{30,60}$/.test(token)) {
      throw new Error("That doesn't look like a Telegram bot token (expected 123456:ABC…).");
    }
    if (token === env.telegram.botToken) {
      throw new Error("That's the token of StackPilot's own bot. Create a separate bot in @BotFather for your project.");
    }
    const r = await tgApi.getMe(token);
    if (!r.ok) return res.status(400).json({ ok: false, error: r.error });
    res.json({ ok: true, bot: r.bot });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// ---- Live CPU / RAM ----
router.get('/projects/:id/stats', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    const stats = await worker.getStats(p.id);
    res.json({ ok: true, stats });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// ---- Backups ----
router.get('/projects/:id/backups', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    res.json({ ok: true, backups: await backupSvc.list(p.id) });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

router.post('/projects/:id/backups', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    const plan = await planSvc.getUserPlan(req.user.id);
    const backup = await backupSvc.create(p.id, plan.maxBackups);
    res.json({ ok: true, backup });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

router.post('/projects/:id/backups/:backupId/restore', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    await backupSvc.restore(p.id, req.params.backupId);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

router.delete('/projects/:id/backups/:backupId', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    await backupSvc.remove(p.id, req.params.backupId);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Logs
router.get('/projects/:id/logs', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    const info = await worker.getInfo(p.id);
    res.json({ ok: true, logs: info?.logs || [], running: !!info?.running });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Delete project
router.delete('/projects/:id', async (req, res) => {
  try {
    await projectSvc.deleteProject(req.params.id, req.user.id);
    // best-effort: stop the process and remove the worker's copy
    await worker.dispatch({ action: 'remove', projectId: req.params.id });
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

module.exports = router;
