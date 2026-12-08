// middleware/admin.js — role check
const { safeGet } = require('../db/redis');
const keys = require('../db/keys');

async function adminOnly(req, res, next) {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({ ok: false, error: 'Not authenticated' });
    }
    const role = await safeGet(keys.userRole(req.user.id));
    if (role !== 'admin') {
      return res.status(403).json({ ok: false, error: 'Admin only' });
    }
    req.isAdmin = true;
    next();
  } catch (err) {
    console.error('[admin] check failed', err.message);
    res.status(500).json({ ok: false, error: 'Role check failed' });
  }
}

module.exports = { adminOnly };
