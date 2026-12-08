// routes/weblookup.routes.js
const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const { sensitiveLimiter } = require('../middleware/rateLimit');
const website = require('../services/websiteService');
const dnsSvc = require('../services/dnsService');

router.use(telegramAuth, sensitiveLimiter);

router.post('/http-status', async (req, res) => {
  try {
    const r = await website.httpStatus(req.body.url);
    res.json({ ok: true, result: r });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

router.post('/headers', async (req, res) => {
  try {
    const r = await website.headers(req.body.url);
    res.json({ ok: true, result: r });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

router.post('/robots-txt', async (req, res) => {
  try {
    const r = await website.robotsTxt(req.body.url);
    res.json({ ok: true, result: r });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

router.post('/dns', async (req, res) => {
  try {
    const r = await dnsSvc.lookup(req.body.host, req.body.type);
    res.json({ ok: true, result: r });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

module.exports = router;
