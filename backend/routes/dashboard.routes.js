// routes/dashboard.routes.js — overview for the home screen
const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const projectSvc = require('../services/projectService');
const planSvc = require('../services/planService');
const notifSvc = require('../services/notificationService');

router.get('/', telegramAuth, async (req, res) => {
  try {
    const [projects, plan, notes] = await Promise.all([
      projectSvc.listProjects(req.user.id),
      planSvc.getUserPlan(req.user.id),
      notifSvc.list(req.user.id, 20),
    ]);
    res.json({
      ok: true,
      user: req.user,
      botsOverview: projects.map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status,
        runtime: p.runtime,
      })),
      notifications: notes.slice(0, 5),
      unread: notes.filter((n) => !n.read).length,
      usage: { plan: plan.name, bots: projects.length, limit: plan.maxBots },
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

module.exports = router;
