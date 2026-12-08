// routes/internal.routes.js — worker -> backend only (shared secret)
// The worker runs as a separate Render service with its own disk, so it can't
// read the backend's project files directly. It pulls a zip instead.
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const zipSvc = require('../services/zipService');

const SECRET = process.env.WORKER_SECRET || '';

function secretOk(given) {
  if (!SECRET || typeof given !== 'string') return false; // fail closed
  const a = Buffer.from(given);
  const b = Buffer.from(SECRET);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.use((req, res, next) => {
  if (!secretOk(req.header('X-Worker-Secret'))) {
    return res.status(401).json({ ok: false, error: 'Bad secret' });
  }
  next();
});

router.get('/projects/:id/archive', async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) {
    return res.status(400).json({ ok: false, error: 'Bad project id' });
  }
  try {
    const buf = await zipSvc.buildArchive(req.params.id);
    res.type('application/zip').send(buf);
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

module.exports = router;
