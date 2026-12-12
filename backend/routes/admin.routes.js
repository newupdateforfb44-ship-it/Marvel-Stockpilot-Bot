// routes/admin.routes.js — admin-only, all routes gated
const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const { adminOnly } = require('../middleware/admin');
const { redis, safeGet, safeSet } = require('../db/redis');
const keys = require('../db/keys');
const planSvc = require('../services/planService');
const notifSvc = require('../services/notificationService');
const auditSvc = require('../services/auditService');

router.use(telegramAuth, adminOnly);

const isId = (v) => /^\d{1,15}$/.test(String(v));

// Overview
router.get('/overview', async (req, res) => {
  let userCount = 0;
  let projectCount = 0;
  try {
    // scan users
    let cursor = '0';
    do {
      const [next, batch] = await redis.scan(cursor, { match: 'user:*', count: 500 });
      cursor = next;
      for (const k of batch || []) {
        if (k.split(':').length === 2) userCount++;
      }
    } while (cursor !== '0');
    let pcursor = '0';
    do {
      const [next, batch] = await redis.scan(pcursor, { match: 'project:*', count: 500 });
      pcursor = next;
      for (const k of batch || []) {
        if (k.split(':').length === 2) projectCount++;
      }
    } while (pcursor !== '0');
  } catch (e) {
    console.error('[admin] scan failed', e.message);
  }
  res.json({ ok: true, userCount, projectCount, plans: planSvc.PLANS });
});

// List users (paged scan)
router.get('/users', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '50', 10), 200);
  try {
    let cursor = '0';
    const users = [];
    do {
      const [next, batch] = await redis.scan(cursor, { match: 'user:*', count: 500 });
      cursor = next;
      for (const k of batch || []) {
        if (k.split(':').length !== 2) continue;
        const u = await safeGet(k);
        if (u && u.id) {
          const role = (await safeGet(keys.userRole(u.id))) || 'user';
          const plan = (await safeGet(`user:${u.id}:plan`)) || 'free';
          const suspended = !!(await safeGet(`user:${u.id}:suspended`));
          users.push({ ...u, role, plan, suspended });
        }
        if (users.length >= limit) break;
      }
      if (users.length >= limit) break;
    } while (cursor !== '0');
    res.json({ ok: true, users });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Update user (role, plan)
router.post('/users/:id', async (req, res) => {
  const { id } = req.params;
  const { role, plan, suspended } = req.body || {};
  try {
    if (!isId(id)) throw new Error('Bad user id');
    if (!(await safeGet(keys.user(id)))) throw new Error('User not found');
    if (String(id) === String(req.user.id) && (suspended === true || role === 'user')) {
      throw new Error("You can't suspend or demote yourself");
    }
    if (role) {
      if (!['user', 'admin'].includes(role)) throw new Error('Bad role');
      await safeSet(keys.userRole(id), role);
    }
    if (plan) {
      await planSvc.setUserPlan(id, plan);
    }
    if (typeof suspended === 'boolean') {
      await safeSet(`user:${id}:suspended`, suspended);
    }
    await auditSvc.log(req.user.id, 'admin.update_user', { id, role, plan, suspended });
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

// Announcement broadcast
router.post('/announce', async (req, res) => {
  const { title, body } = req.body;
  if (!title || !body) return res.status(400).json({ ok: false, error: 'title+body required' });
  try {
    // Redis list: atomic push (the old read-modify-write lost concurrent posts)
    const item = {
      id: Date.now().toString(),
      ts: new Date().toISOString(),
      title: String(title).slice(0, 120),
      body: String(body).slice(0, 2000),
    };
    await redis.lpush(keys.announcements(), JSON.stringify(item));
    await redis.ltrim(keys.announcements(), 0, 49);
    await auditSvc.log(req.user.id, 'admin.announce', { title });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Audit log
router.get('/audit', async (req, res) => {
  const logs = await auditSvc.list(parseInt(req.query.limit || '100', 10));
  res.json({ ok: true, logs });
});

// Send notification to a user (admin action)
router.post('/notify/:userId', async (req, res) => {
  const { title, body, type } = req.body || {};
  if (!isId(req.params.userId)) return res.status(400).json({ ok: false, error: 'Bad user id' });
  if (!title) return res.status(400).json({ ok: false, error: 'title required' });
  const note = await notifSvc.send(req.params.userId, { title, body, type: type || 'admin' });
  await auditSvc.log(req.user.id, 'admin.notify', { userId: req.params.userId, title });
  res.json({ ok: true, note });
});

module.exports = router;
