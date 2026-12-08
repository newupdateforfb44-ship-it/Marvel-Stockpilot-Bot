// middleware/planGuard.js — enforce plan limits server-side
const planSvc = require('../services/planService');

async function requireBotSlot(req, res, next) {
  try {
    const { allowed, plan, count } = await planSvc.canCreateBot(req.user.id);
    if (!allowed) {
      return res.status(403).json({
        ok: false,
        error: `Plan limit reached (${plan.name}: ${count}/${plan.maxBots} bots). Upgrade to add more.`,
        plan,
        count,
      });
    }
    req.userPlan = plan;
    next();
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
}

module.exports = { requireBotSlot };
