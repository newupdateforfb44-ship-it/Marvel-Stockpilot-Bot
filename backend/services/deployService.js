// services/deployService.js — deploy history + safe file replacement + rollback
// Every code change that "deploys" (ZIP upload, GitHub import, backup restore,
// rollback) records a snapshot in Upstash. The last KEEP snapshots are kept.
const storage = require('./storageService');
const zipSvc = require('./zipService');
const { safeGet, safeSet } = require('../db/redis');
const keys = require('../db/keys');

const KEEP = 10;
const ID_RE = /^\d{10,16}$/;
const chains = new Map(); // projectId -> promise (serialise writers per project)

const snapKey = (projectId, id) => `snap:deploy:${projectId}:${id}`;

function serial(projectId, fn) {
  const prev = chains.get(projectId) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  chains.set(projectId, next);
  return next;
}

// Replace ALL project files with a zip. If the zip is bad, the previous files
// are put back — a failed import can never leave the project empty.
async function replaceFiles(projectId, buf, { stripRoot = true } = {}) {
  const before = await zipSvc.buildArchive(projectId);
  await storage.removeProject(projectId);
  try {
    return await zipSvc.extractZip(projectId, buf, { stripRoot });
  } catch (e) {
    await storage.removeProject(projectId);
    await zipSvc.extractZip(projectId, before, { stripRoot: false }).catch(() => {});
    throw e;
  }
}

function record(projectId, { source, note = '' }) {
  return serial(projectId, async () => {
    const buf = await zipSvc.buildArchive(projectId);
    // unique id even if two snapshots land in the same millisecond
    let id = String(Date.now());
    const current = (await safeGet(keys.projectDeployments(projectId))) || [];
    while (current.some((e) => e.id === id)) id = String(Number(id) + 1);
    await storage.saveBlob(snapKey(projectId, id), buf);
    const entry = {
      id,
      ts: new Date(Number(id)).toISOString(),
      source,
      note: String(note).slice(0, 200),
      size: buf.length,
    };
    const list = [entry, ...current];
    for (const old of list.slice(KEEP)) await storage.deleteBlob(snapKey(projectId, old.id));
    await safeSet(keys.projectDeployments(projectId), list.slice(0, KEEP));
    return entry;
  });
}

const list = async (projectId) => (await safeGet(keys.projectDeployments(projectId))) || [];

async function rollback(projectId, id) {
  if (!ID_RE.test(String(id))) throw new Error('Bad deployment id');
  return serial(projectId, async () => {
    const entries = await list(projectId);
    const target = entries.find((e) => e.id === id);
    if (!target) throw new Error('Deployment not found');
    const buf = await storage.loadBlob(snapKey(projectId, id));
    if (!buf) throw new Error('Snapshot file is missing');
    await replaceFiles(projectId, buf, { stripRoot: false });
    return target;
  }).then(async (target) => {
    await record(projectId, { source: 'rollback', note: `Rolled back to ${target.ts}` });
    return target;
  });
}

async function removeAll(projectId) {
  chains.delete(projectId);
  for (const e of await list(projectId)) await storage.deleteBlob(snapKey(projectId, e.id));
  await require('../db/redis').safeDel(keys.projectDeployments(projectId));
}

module.exports = { record, list, rollback, replaceFiles, removeAll, KEEP };
