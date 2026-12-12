// services/planService.js — plan definitions + entitlement checks
const { safeGet, safeSet } = require('../db/redis');
const keys = require('../db/keys');

const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    maxBots: 1,
    maxBackups: 1,
    apiLabDaily: 50,
    weblookupDaily: 100,
    deployScanDaily: 10,
    scheduledRestart: false,
    premiumTools: false,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    maxBots: 10,
    maxBackups: 20,
    apiLabDaily: 5000,
    weblookupDaily: 10000,
    deployScanDaily: 200,
    scheduledRestart: true,
    premiumTools: true,
  },
  custom: {
    id: 'custom',
    name: 'Custom',
    maxBots: 100,
    maxBackups: 100,
    apiLabDaily: 100000,
    weblookupDaily: 100000,
    deployScanDaily: 5000,
    scheduledRestart: true,
    premiumTools: true,
  },
};

async function getUserPlan(userId) {
  const planId = (await safeGet(`user:${userId}:plan`)) || 'free';
  return PLANS[planId] || PLANS.free;
}

async function setUserPlan(userId, planId) {
  if (!PLANS[planId]) throw new Error('Unknown plan');
  await safeSet(`user:${userId}:plan`, planId);
}

async function countBots(userId) {
  const list = (await safeGet(keys.userProjects(userId))) || [];
  return list.length;
}

async function canCreateBot(userId) {
  const plan = await getUserPlan(userId);
  const count = await countBots(userId);
  return { allowed: count < plan.maxBots, plan, count };
}

// Daily usage counter for tools / weblookup / apilab
function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

async function bumpUsage(userId, kind) {
  const key = `user:${userId}:usage:${kind}:${todayKey()}`;
  const { redis } = require('../db/redis');
  try {
    const n = await redis.incr(key);
    if (n === 1) await redis.expire(key, 86400 * 2);
    return n;
  } catch {
    return 0;
  }
}

async function getUsage(userId, kind) {
  const { safeGet } = require('../db/redis');
  return Number(await safeGet(`user:${userId}:usage:${kind}:${todayKey()}`)) || 0;
}

async function canUseTool(userId, kind) {
  const plan = await getUserPlan(userId);
  const used = await getUsage(userId, kind);
  const limit =
    kind === 'apilab'
      ? plan.apiLabDaily
      : kind === 'weblookup'
      ? plan.weblookupDaily
      : kind === 'deployscan'
      ? plan.deployScanDaily
      : 100000;
  return { allowed: used < limit, used, limit, plan };
}

module.exports = {
  PLANS,
  getUserPlan,
  setUserPlan,
  countBots,
  canCreateBot,
  bumpUsage,
  getUsage,
  canUseTool,
};
