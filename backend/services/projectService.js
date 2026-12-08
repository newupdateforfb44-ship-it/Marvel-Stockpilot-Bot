// services/projectService.js — project CRUD + ownership
const crypto = require('crypto');
const { safeGet, safeSet, safeDel } = require('../db/redis');
const keys = require('../db/keys');
const storage = require('./storageService');

async function createProject(userId, { name, runtime, startCommand, installCommand, mainFile }) {
  const id = crypto.randomUUID();
  const project = {
    id,
    ownerId: userId,
    name: name || 'untitled-bot',
    runtime: runtime || 'node',
    startCommand: startCommand || 'node index.js',
    installCommand: installCommand || 'npm install',
    mainFile: mainFile || 'index.js',
    status: 'stopped',
    createdAt: new Date().toISOString(),
    lastDeployedAt: null,
    lastStartedAt: null,
    restartCount: 0,
  };
  await safeSet(keys.project(id), project);
  const list = (await safeGet(keys.userProjects(userId))) || [];
  list.push(id);
  await safeSet(keys.userProjects(userId), list);
  await storage.ensureProjectDir(id);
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
  const list = (await safeGet(keys.userProjects(userId))) || [];
  await safeSet(
    keys.userProjects(userId),
    list.filter((id) => id !== projectId)
  );
  await safeDel(keys.project(projectId));
  await safeDel(keys.projectEnv(projectId));
  await safeDel(keys.projectDeployments(projectId));
  await safeDel(keys.projectBackups(projectId));
  await storage.removeProject(projectId);
}

// Env vars — stored separately, never returned to frontend in full
async function getEnv(projectId) {
  return (await safeGet(keys.projectEnv(projectId))) || {};
}

async function setEnv(projectId, envObj) {
  await safeSet(keys.projectEnv(projectId), envObj);
}

module.exports = {
  createProject,
  getProject,
  assertOwner,
  updateProject,
  listProjects,
  deleteProject,
  getEnv,
  setEnv,
};
