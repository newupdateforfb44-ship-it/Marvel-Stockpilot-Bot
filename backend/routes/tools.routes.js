// routes/tools.routes.js
const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const registry = require('../services/toolRegistry');

router.get('/', telegramAuth, (req, res) => {
  res.json({ ok: true, tools: registry.TOOLS, categories: registry.byCategory() });
});

router.get('/:id', telegramAuth, (req, res) => {
  const t = registry.get(req.params.id);
  if (!t) return res.status(404).json({ ok: false, error: 'Tool not found' });
  res.json({ ok: true, tool: t });
});

module.exports = router;
