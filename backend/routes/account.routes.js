// routes/account.routes.js — plan + today's usage for the Account screen
const express = require('express');
const router = express.Router();
const { telegramAuth } = require('../middleware/auth');
const planSvc = require('../services/planService');

router.get('/', telegramAuth, async (req, res) => {
  try {
    const [plan, bots, weblookup, apilab] = await Promise.all([
      planSvc.getUserPlan(req.user.id),
      planSvc.countBots(req.user.id),
      planSvc.getUsage(req.user.id, 'weblookup'),
      planSvc.getUsage(req.user.id, 'apilab'),
    ]);
    res.json({
      ok: true,
      plan,
      usage: {
        bots: { used: bots, limit: plan.maxBots },
        weblookup: { used: weblookup, limit: plan.weblookupDaily },
        apilab: { used: apilab, limit: plan.apiLabDaily },
      },
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

module.exports = router;
