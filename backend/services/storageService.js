// services/storageService.js — persistent file storage abstraction
// In prod: S3/R2. In dev: local disk under ./storage (NOT for prod).
const fs = require('fs').promises;
const path = require('path');
const env = require('../config/env');

const LOCAL_ROOT = process.env.STORAGE_ROOT || path.join(__dirname, '..', 'storage');

function projectDir(projectId) {
  return path.join(LOCAL_ROOT, 'projects', projectId);
}

async function ensureProjectDir(projectId) {
  const dir = projectDir(projectId);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

// Safe path join — never escape projectDir
function safeJoin(projectId, relPath) {
  const base = path.resolve(projectDir(projectId));
  const target = path.resolve(base, relPath || '.');
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw new Error('Path traversal blocked');
  }
  return target;
}

async function writeFile(projectId, relPath, content) {
  const p = safeJoin(projectId, relPath);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, content);
}

async function readFile(projectId, relPath) {
  const p = safeJoin(projectId, relPath);
  return fs.readFile(p, 'utf8');
}

async function listTree(projectId, relPath = '.') {
  const root = safeJoin(projectId, relPath);
  const out = [];

  async function walk(dir, prefix) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) {
        out.push({ path: rel, type: 'dir' });
        await walk(path.join(dir, e.name), rel);
      } else {
        const stat = await fs.stat(path.join(dir, e.name));
        out.push({ path: rel, type: 'file', size: stat.size });
      }
    }
  }

  await walk(root, '');
  return out;
}

async function deletePath(projectId, relPath) {
  const p = safeJoin(projectId, relPath);
  await fs.rm(p, { recursive: true, force: true });
}

async function movePath(projectId, from, to) {
  const src = safeJoin(projectId, from);
  const dst = safeJoin(projectId, to);
  await fs.mkdir(path.dirname(dst), { recursive: true });
  await fs.rename(src, dst);
}

async function removeProject(projectId) {
  await fs.rm(projectDir(projectId), { recursive: true, force: true });
}

module.exports = {
  projectDir,
  ensureProjectDir,
  safeJoin,
  writeFile,
  readFile,
  listTree,
  deletePath,
  movePath,
  removeProject,
};
