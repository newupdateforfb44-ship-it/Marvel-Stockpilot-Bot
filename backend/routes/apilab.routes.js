// routes/apilab.routes.js — SSRF-safe HTTP request sender
const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const { sensitiveLimiter } = require('../middleware/rateLimit');
const planSvc = require('../services/planService');
const { safeRequest } = require('../services/safeHttp');

router.use(telegramAuth, sensitiveLimiter);

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'];
// never let a caller spoof these
const BLOCKED_HEADERS = new Set(['host', 'content-length', 'connection', 'transfer-encoding']);

router.post('/send', async (req, res) => {
  try {
    const { method = 'GET', url, headers = {}, body } = req.body || {};
    const m = String(method).toUpperCase();
    if (!METHODS.includes(m)) throw new Error('Unsupported method');
    if (typeof url !== 'string' || !url) throw new Error('url required');
    if (body != null && typeof body !== 'string') throw new Error('body must be a string');
    if (body && body.length > 100 * 1024) throw new Error('Body too large (100KB max)');

    const { allowed, used, limit } = await planSvc.canUseTool(req.user.id, 'apilab');
    if (!allowed) {
      return res.status(429).json({
        ok: false,
        error: `Daily API Lab limit reached (${used}/${limit}). Upgrade for more.`,
      });
    }
    await planSvc.bumpUsage(req.user.id, 'apilab');

    const clean = {};
    for (const [k, v] of Object.entries(headers && typeof headers === 'object' ? headers : {})) {
      if (typeof v === 'string' && k && !BLOCKED_HEADERS.has(k.toLowerCase())) clean[k] = v;
    }
    const r = await safeRequest(url, {
      method: m,
      headers: clean,
      body,
      maxBytes: 200 * 1024,
    });
    res.json({
      ok: true,
      result: {
        status: r.status,
        statusText: r.statusText,
        headers: r.headers,
        body: r.body,
        truncated: r.truncated,
        responseTimeMs: r.ms,
      },
    });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

module.exports = router;
