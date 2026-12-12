// routes/deployguide.routes.js — Deploy Advisor: upload a ZIP, get a scan + per-host guides.
// Pure rule-based analysis (no AI, no outside calls). The ZIP is read in memory
// and never stored; env values the user types stay in their browser.
const express = require('express');
const multer = require('multer');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const { sensitiveLimiter } = require('../middleware/rateLimit');
const planSvc = require('../services/planService');
const { analyzeZip, fixZip, MAX_ZIP_BYTES } = require('../services/deployGuide');

const FIX_IDS = new Set(['remove-junk', 'remove-env', 'env-example', 'gitignore', 'start-script', 'engines', 'port-env', 'bind-all', 'py-requirements', 'keepalive', 'host-files', 'deploy-notes']);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_ZIP_BYTES, files: 1 } });

router.use(telegramAuth, sensitiveLimiter);

router.post('/scan', (req, res) => {
  upload.single('file')(req, res, async (uploadErr) => {
    try {
      if (uploadErr) {
        const tooBig = uploadErr.code === 'LIMIT_FILE_SIZE';
        return res.status(400).json({ ok: false, error: tooBig ? 'ZIP too large (25MB max). Leave out node_modules, build folders and media, then zip again.' : 'Upload failed' });
      }
      if (!req.file) return res.status(400).json({ ok: false, error: 'Attach a ZIP file' });

      const { allowed, used, limit } = await planSvc.canUseTool(req.user.id, 'deployscan');
      if (!allowed) {
        return res.status(429).json({ ok: false, error: `Daily scan limit reached (${used}/${limit}). Upgrade for more.` });
      }

      const result = analyzeZip(req.file.buffer, String(req.file.originalname || '').slice(0, 120));
      await planSvc.bumpUsage(req.user.id, 'deployscan');
      res.json({ ok: true, ...result });
    } catch (e) {
      // analysis errors are user-facing ("Not a valid ZIP", "too many files"...)
      res.status(400).json({ ok: false, error: e.message || 'Could not scan that file' });
    }
  });
});

// Build a repaired copy of the uploaded ZIP. Fields: file, host (optional id), fixes (JSON array of fix ids).
router.post('/fix', (req, res) => {
  upload.single('file')(req, res, async (uploadErr) => {
    try {
      if (uploadErr) return res.status(400).json({ ok: false, error: uploadErr.code === 'LIMIT_FILE_SIZE' ? 'ZIP too large (25MB max).' : 'Upload failed' });
      if (!req.file) return res.status(400).json({ ok: false, error: 'Attach a ZIP file' });
      let ids = [];
      try { ids = JSON.parse(String(req.body.fixes || '[]')); } catch { /* ignore */ }
      ids = (Array.isArray(ids) ? ids : []).map(String).filter((x) => FIX_IDS.has(x));
      if (!ids.length) return res.status(400).json({ ok: false, error: 'Choose at least one fix' });
      const hostId = /^[a-z-]{1,30}$/.test(String(req.body.host || '')) ? String(req.body.host) : '';

      const { allowed, used, limit } = await planSvc.canUseTool(req.user.id, 'deployscan');
      if (!allowed) return res.status(429).json({ ok: false, error: `Daily scan limit reached (${used}/${limit}). Upgrade for more.` });

      const r = fixZip(req.file.buffer, String(req.file.originalname || '').slice(0, 120), { hostId, fixIds: ids });
      await planSvc.bumpUsage(req.user.id, 'deployscan');
      res.set({
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${r.filename}"`,
        'X-Fix-Summary': encodeURIComponent(JSON.stringify({ applied: r.applied.map((a) => a.id), remaining: r.remaining.length, files: r.fileCount })),
        'Access-Control-Expose-Headers': 'Content-Disposition, X-Fix-Summary',
      });
      res.send(r.zip);
    } catch (e) {
      res.status(400).json({ ok: false, error: e.message || 'Could not fix that file' });
    }
  });
});

module.exports = router;
