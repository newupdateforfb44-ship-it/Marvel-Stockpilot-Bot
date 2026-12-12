// services/projectService.js — project CRUD + ownership
const crypto = require('crypto');
const { safeGet, safeSet, safeDel } = require('../db/redis');
const keys = require('../db/keys');
const storage = require('./storageService');
const planSvc = require('./planService');
const { redis } = require('../db/redis');

const RUNTIMES = ['node', 'python'];
const RESTART_HOURS = [0, 3, 6, 12, 24];
const templates = require('./templates');
const backupSvc = require('./backupService');
const deploySvc = require('./deployService');

function cleanStr(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\r\n\0]/g, ' ').trim().slice(0, max);
}

// Tiny per-user lock so two concurrent creates can't both read the same project
// list and overwrite each other (which also bypassed the plan limit).
async function withUserLock(userId, fn) {
  const lockKey = `lock:user:${userId}:projects`;
  const got = await redis.set(lockKey, '1', { nx: true, ex: 10 });
  if (!got) throw new Error('Busy, try again');
  try {
    return await fn();
  } finally {
    try { await redis.del(lockKey); } catch {}
  }
}

// Whitelist + sanitize user-editable settings
function cleanSettings(input) {
  const out = {};
  if (input.name !== undefined) out.name = cleanStr(input.name, 60) || 'untitled-bot';
  if (input.runtime !== undefined && RUNTIMES.includes(input.runtime)) out.runtime = input.runtime;
  if (input.startCommand !== undefined) out.startCommand = cleanStr(input.startCommand, 200);
  if (input.installCommand !== undefined) out.installCommand = cleanStr(input.installCommand, 200);
  if (input.autoRestart !== undefined) out.autoRestart = !!input.autoRestart;
  if (input.scheduledRestartHours !== undefined) {
    const h = Number(input.scheduledRestartHours);
    if (!RESTART_HOURS.includes(h)) throw new Error('Invalid restart interval');
    out.scheduledRestartHours = h;
  }
  return out;
}

async function createProject(userId, input = {}) {
  return withUserLock(userId, () => createProjectLocked(userId, input));
}

async function createProjectLocked(userId, input) {
  const { allowed, plan, count } = await planSvc.canCreateBot(userId);
  if (!allowed) {
    throw new Error(`Plan limit reached (${plan.name}: ${count}/${plan.maxBots} bots)`);
  }
  const tpl = input.template ? templates.get(input.template) : null;
  if (input.template && !tpl) throw new Error('Unknown template');
  const runtime = tpl ? tpl.runtime : RUNTIMES.includes(input.runtime) ? input.runtime : 'node';
  const id = crypto.randomUUID();
  const project = {
    id,
    ownerId: userId,
    name: cleanStr(input.name, 60) || 'untitled-bot',
    runtime,
    startCommand: (tpl && tpl.startCommand) || cleanStr(input.startCommand, 200) || (runtime === 'python' ? 'python main.py' : 'node index.js'),
    installCommand: tpl ? tpl.installCommand : cleanStr(input.installCommand, 200) || (runtime === 'python' ? 'pip install -r requirements.txt' : 'npm install'),
    mainFile: (tpl && tpl.mainFile) || cleanStr(input.mainFile, 100) || (runtime === 'python' ? 'main.py' : 'index.js'),
    status: 'stopped',
    createdAt: new Date().toISOString(),
    lastDeployedAt: null,
    lastStartedAt: null,
    restartCount: 0,
    autoRestart: true,          // restart automatically after a crash (max 3 per 10 min)
    scheduledRestartHours: 0,   // Pro: periodic restart; 0 = off
  };
  await safeSet(keys.project(id), project);
  const list = (await safeGet(keys.userProjects(userId))) || [];
  list.push(id);
  await safeSet(keys.userProjects(userId), list);
  await storage.ensureProjectDir(id);
  if (tpl) {
    for (const [file, content] of Object.entries(tpl.files)) await storage.writeFile(id, file, content);
  }
  return project;
}

async function getProject(projectId) {
  return safeGet(keys.project(projectId));
}

async function assertOwner(projectId, userId) {
  const p = await getProject(projectId);
  if (!p) throw new Error('Project not found');
  if (p.ownerId !== userId) throw new Error('Forbidden');
  return p;
}

async function updateProject(projectId, patch) {
  const p = await getProject(projectId);
  if (!p) throw new Error('Project not found');
  const next = { ...p, ...patch, id: p.id, ownerId: p.ownerId };
  await safeSet(keys.project(projectId), next);
  return next;
}

async function listProjects(userId) {
  const ids = (await safeGet(keys.userProjects(userId))) || [];
  const out = [];
  for (const id of ids) {
    const p = await safeGet(keys.project(id));
    if (p) out.push(p);
  }
  return out;
}

async function deleteProject(projectId, userId) {
  await assertOwner(projectId, userId);
  await withUserLock(userId, async () => {
    const list = (await safeGet(keys.userProjects(userId))) || [];
    await safeSet(
      keys.userProjects(userId),
      list.filter((id) => id !== projectId)
    );
  });
  await safeDel(keys.project(projectId));
  await safeDel(keys.projectEnv(projectId));
  await safeDel(keys.projectDeployments(projectId));
  await safeDel(keys.projectBackups(projectId));
  await storage.removeProject(projectId);
  await backupSvc.removeAll(projectId);
  await deploySvc.removeAll(projectId);
}

// Env vars — stored separately, never returned to frontend in full
async function getEnv(projectId) {
  return (await safeGet(keys.projectEnv(projectId))) || {};
}

async function setEnv(projectId, envObj) {
  await safeSet(keys.projectEnv(projectId), envObj);
}

module.exports = {
  cleanSettings,
  createProject,
  getProject,
  assertOwner,
  updateProject,
  listProjects,
  deleteProject,
  getEnv,
  setEnv,
};
