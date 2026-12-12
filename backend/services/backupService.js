// services/backupService.js — zip snapshots of a project's files, stored in Upstash
const storage = require('./storageService');
const zipSvc = require('./zipService');
const deploySvc = require('./deployService');
const { safeGet, safeSet, safeDel } = require('../db/redis');
const keys = require('../db/keys');

const ID_RE = /^\d{10,16}$/;
const blobKey = (projectId, id) => `snap:backup:${projectId}:${id}`;

async function list(projectId) {
  const items = (await safeGet(keys.projectBackups(projectId))) || [];
  return items.slice().sort((a, b) => b.id.localeCompare(a.id));
}

async function create(projectId, maxBackups, { force = false } = {}) {
  const existing = await list(projectId);
  if (!force && existing.length >= maxBackups) {
    throw new Error(`Backup limit reached (${existing.length}/${maxBackups}). Delete an old backup first.`);
  }
  const buf = await zipSvc.buildArchive(projectId);
  let id = String(Date.now());
  while (existing.some((b) => b.id === id)) id = String(Number(id) + 1);
  await storage.saveBlob(blobKey(projectId, id), buf);
  const entry = { id, createdAt: new Date(Number(id)).toISOString(), size: buf.length };
  await safeSet(keys.projectBackups(projectId), [entry, ...existing]);
  return entry;
}

function checkId(backupId) {
  if (!ID_RE.test(String(backupId))) throw new Error('Bad backup id');
  return String(backupId);
}

async function remove(projectId, backupId) {
  const id = checkId(backupId);
  const existing = await list(projectId);
  await storage.deleteBlob(blobKey(projectId, id));
  await safeSet(keys.projectBackups(projectId), existing.filter((b) => b.id !== id));
}

async function restore(projectId, backupId) {
  const id = checkId(backupId);
  const buf = await storage.loadBlob(blobKey(projectId, id));
  if (!buf) throw new Error('Backup not found');
  // Snapshot first so a bad restore can be undone (kept as an automatic backup)
  const safetyBuf = await zipSvc.buildArchive(projectId);
  const current = await list(projectId);
  let safetyId = String(Date.now());
  while (current.some((b) => b.id === safetyId)) safetyId = String(Number(safetyId) + 1);
  await storage.saveBlob(blobKey(projectId, safetyId), safetyBuf);
  await safeSet(keys.projectBackups(projectId), [
    { id: safetyId, createdAt: new Date(Number(safetyId)).toISOString(), size: safetyBuf.length },
    ...current,
  ]);

  await deploySvc.replaceFiles(projectId, buf, { stripRoot: false });
  await deploySvc.record(projectId, { source: 'restore', note: 'Restored from a backup' });
}

async function removeAll(projectId) {
  for (const b of await list(projectId)) await storage.deleteBlob(blobKey(projectId, b.id));
  await safeDel(keys.projectBackups(projectId));
}

module.exports = { list, create, restore, remove, removeAll };
