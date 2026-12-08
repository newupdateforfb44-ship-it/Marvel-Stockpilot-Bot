// routes/dashboard.routes.js — stub for phase 3
const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');

router.get('/', telegramAuth, async (req, res) => {
  res.json({
    ok: true,
    user: req.user,
    recentTools: [],
    favourites: [],
    botsOverview: [],
    notifications: [],
    usage: { plan: 'free', bots: 0, limit: 1 },
  });
});

module.exports = router;
