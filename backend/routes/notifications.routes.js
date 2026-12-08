// routes/notifications.routes.js — per-user notifications + announcements
const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const notifSvc = require('../services/notificationService');

router.use(telegramAuth);

router.get('/', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '50', 10) || 50, 200);
  const notifications = await notifSvc.list(req.user.id, limit);
  res.json({ ok: true, notifications });
});

router.post('/:id/read', async (req, res) => {
  const done = await notifSvc.markRead(req.user.id, req.params.id);
  res.json({ ok: true, updated: done });
});

module.exports = router;
