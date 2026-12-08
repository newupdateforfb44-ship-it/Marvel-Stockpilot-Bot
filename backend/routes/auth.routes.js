// routes/auth.routes.js — session bootstrap + profile
const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const { safeGet } = require('../db/redis');
const keys = require('../db/keys');

router.post('/login', telegramAuth, async (req, res) => {
  const role = await safeGet(keys.userRole(req.user.id));
  res.json({
    ok: true,
    user: req.user,
    role: role || 'user',
    isAdmin: role === 'admin',
  });
});

router.get('/me', telegramAuth, async (req, res) => {
  const role = await safeGet(keys.userRole(req.user.id));
  res.json({
    ok: true,
    user: req.user,
    role: role || 'user',
    isAdmin: role === 'admin',
  });
});

module.exports = router;
