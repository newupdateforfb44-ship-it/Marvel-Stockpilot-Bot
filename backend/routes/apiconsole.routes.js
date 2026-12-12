// routes/apiconsole.routes.js — API Console (profiles, docs, saved requests, send)
const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const { sensitiveLimiter } = require('../middleware/rateLimit');
const svc = require('../services/apiConsoleService');
const shop = require('../services/shopService');

router.use(telegramAuth, sensitiveLimiter);

const ID_RE = /^[0-9a-f-]{36}$/i;
const fail = (res, e) => res.status(400).json({ ok: false, error: e.message });

router.use('/profiles/:id', (req, res, next) => {
  if (!ID_RE.test(req.params.id)) return res.status(400).json({ ok: false, error: 'Bad id' });
  next();
});

router.get('/profiles', async (req, res) => {
  try {
    const list = await svc.getProfiles(req.user.id);
    res.json({ ok: true, profiles: list.map(svc.publicProfile) });
  } catch (e) {
    fail(res, e);
  }
});

router.post('/profiles', async (req, res) => {
  try {
    res.json({ ok: true, profile: await svc.createProfile(req.user.id, req.body || {}) });
  } catch (e) {
    fail(res, e);
  }
});

router.patch('/profiles/:id', async (req, res) => {
  try {
    res.json({ ok: true, profile: await svc.updateProfile(req.user.id, req.params.id, req.body || {}) });
  } catch (e) {
    fail(res, e);
  }
});

router.delete('/profiles/:id', async (req, res) => {
  try {
    await svc.deleteProfile(req.user.id, req.params.id);
    res.json({ ok: true });
  } catch (e) {
    fail(res, e);
  }
});

router.get('/profiles/:id/docs', async (req, res) => {
  try {
    res.json({ ok: true, docs: await svc.getDocs(req.user.id, req.params.id) });
  } catch (e) {
    fail(res, e);
  }
});

router.post('/profiles/:id/docs', async (req, res) => {
  try {
    res.json({ ok: true, ...(await svc.setDocs(req.user.id, req.params.id, req.body || {})) });
  } catch (e) {
    fail(res, e);
  }
});

router.get('/profiles/:id/requests', async (req, res) => {
  try {
    res.json({ ok: true, requests: await svc.getRequests(req.user.id, req.params.id) });
  } catch (e) {
    fail(res, e);
  }
});

router.post('/profiles/:id/requests', async (req, res) => {
  try {
    res.json({ ok: true, request: await svc.saveRequest(req.user.id, req.params.id, req.body || {}) });
  } catch (e) {
    fail(res, e);
  }
});

router.delete('/profiles/:id/requests/:reqId', async (req, res) => {
  try {
    await svc.deleteRequest(req.user.id, req.params.id, req.params.reqId);
    res.json({ ok: true });
  } catch (e) {
    fail(res, e);
  }
});

router.post('/profiles/:id/send', async (req, res) => {
  try {
    const result = await svc.send(req.user.id, req.params.id, req.body || {});
    res.json({ ok: true, result });
  } catch (e) {
    fail(res, e);
  }
});

router.put('/profiles/:id/shop', async (req, res) => {
  try {
    res.json({ ok: true, profile: await shop.setShop(req.user.id, req.params.id, req.body || {}) });
  } catch (e) {
    fail(res, e);
  }
});

router.post('/profiles/:id/shop/products', async (req, res) => {
  try {
    res.json({ ok: true, ...(await shop.listProducts(req.user.id, req.params.id)) });
  } catch (e) {
    fail(res, e);
  }
});

router.post('/profiles/:id/shop/buy', async (req, res) => {
  try {
    const b = req.body || {};
    res.json({ ok: true, order: await shop.buy(req.user.id, req.params.id, { productId: b.productId, quantity: b.quantity }) });
  } catch (e) {
    fail(res, e);
  }
});

router.get('/history', async (req, res) => {
  try {
    res.json({ ok: true, history: await svc.getHistory(req.user.id) });
  } catch (e) {
    fail(res, e);
  }
});

module.exports = router;
