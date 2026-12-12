// routes/notifications.routes.js — per-user notifications + announcements
const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const notifSvc = require('../services/notificationService');
const { redis } = require('../db/redis');
const keys = require('../db/keys');

async function announcements() {
  try {
    const raw = await redis.lrange(keys.announcements(), 0, 19);
    return raw
      .map((r) => (typeof r === 'string' ? JSON.parse(r) : r))
      .map((a) => ({ ...a, type: 'announcement', read: true }));
  } catch {
    return [];
  }
}

router.use(telegramAuth);

router.get('/', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '50', 10) || 50, 200);
  const [mine, broadcast] = await Promise.all([
    notifSvc.list(req.user.id, limit),
    announcements(),
  ]);
  const notifications = [...mine, ...broadcast].sort(
    (a, b) => new Date(b.ts) - new Date(a.ts)
  );
  res.json({ ok: true, notifications });
});

router.post('/:id/read', async (req, res) => {
  const done = await notifSvc.markRead(req.user.id, req.params.id);
  res.json({ ok: true, updated: done });
});

module.exports = router;
