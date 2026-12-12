// routes/weblookup.routes.js
const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const { sensitiveLimiter } = require('../middleware/rateLimit');
const website = require('../services/websiteService');
const dnsSvc = require('../services/dnsService');
const planSvc = require('../services/planService');
const checks = require('../services/siteCheckService');

router.use(telegramAuth, sensitiveLimiter);

// Enforce the plan's daily weblookup quota (was defined but never checked)
router.use(async (req, res, next) => {
  try {
    const { allowed, used, limit } = await planSvc.canUseTool(req.user.id, 'weblookup');
    if (!allowed) {
      return res.status(429).json({
        ok: false,
        error: `Daily lookup limit reached (${used}/${limit}). Upgrade for more.`,
      });
    }
    await planSvc.bumpUsage(req.user.id, 'weblookup');
    next();
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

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

router.post('/page', async (req, res) => {
  try {
    const url = typeof req.body.url === 'string' ? req.body.url.trim() : '';
    if (!url) throw new Error('url required');
    res.json({ ok: true, result: await website.fetchPage(url) });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

function urlRoute(path, fn) {
  router.post(path, async (req, res) => {
    try {
      const url = typeof req.body.url === 'string' ? req.body.url.trim() : '';
      if (!url) throw new Error('url required');
      res.json({ ok: true, result: await fn(url) });
    } catch (e) {
      res.status(400).json({ ok: false, error: e.message });
    }
  });
}
urlRoute('/redirects', checks.traceRedirects);
urlRoute('/security-headers', checks.securityHeaders);
urlRoute('/seo', checks.seoAudit);
urlRoute('/sitemap', (u) => checks.sitemapCheck(u));

router.post('/ssl', async (req, res) => {
  try {
    res.json({ ok: true, result: await checks.sslCertificate(req.body.host) });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

router.post('/dns-propagation', async (req, res) => {
  try {
    res.json({ ok: true, result: await checks.dnsPropagation(req.body.host, req.body.type) });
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
