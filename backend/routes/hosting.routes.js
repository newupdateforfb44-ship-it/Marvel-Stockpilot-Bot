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

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: zipSvc.MAX_ZIP_SIZE },
});

router.use(telegramAuth);

// List projects
router.get('/projects', async (req, res) => {
  const list = await projectSvc.listProjects(req.user.id);
  res.json({ ok: true, projects: list });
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
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    const tree = await storage.listTree(p.id, '.');
    const env = await projectSvc.getEnv(p.id);
    res.json({
      ok: true,
      project: p,
      tree,
      envKeys: Object.keys(env),
    });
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
    const clean = {};
    for (const [k, v] of Object.entries(envObj)) {
      if (typeof k === 'string' && k.length < 100 && typeof v === 'string') {
        clean[k] = v;
      }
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
    const env = await projectSvc.getEnv(p.id);

    const result = await worker.dispatch({
      action,
      projectId: p.id,
      runtime: p.runtime,
      startCommand: p.startCommand,
      installCommand: p.installCommand,
      env,
    });

    // Don't pretend it worked: if the worker is down / not configured / refused,
    // leave the project's status alone and tell the client.
    if (!result.ok) {
      return res.status(502).json({
        ok: false,
        error: result.error || 'Worker failed to run the action',
      });
    }

    const nextStatus = {
      start: 'running',
      stop: 'stopped',
      restart: 'running',
      rebuild: 'running',
    }[action];

    const patch = { status: nextStatus };
    if (action !== 'stop') patch.lastStartedAt = new Date().toISOString();
    if (action === 'restart') patch.restartCount = (p.restartCount || 0) + 1;
    if (action === 'rebuild') patch.lastDeployedAt = new Date().toISOString();

    const updated = await projectSvc.updateProject(p.id, patch);
    res.json({ ok: true, project: updated, worker: result });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Logs
router.get('/projects/:id/logs', async (req, res) => {
  try {
    const p = await projectSvc.assertOwner(req.params.id, req.user.id);
    const logs = await worker.getLogs(p.id);
    res.json({ ok: true, logs });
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
