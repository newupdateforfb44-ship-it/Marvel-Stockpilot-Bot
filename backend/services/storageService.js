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
  if (!relPath || typeof relPath !== 'string') throw new Error('path required');
  if (typeof content !== 'string') throw new Error('content must be a string');
  const p = safeJoin(projectId, relPath);
  if (p === path.resolve(projectDir(projectId))) throw new Error('Invalid path');
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, content);
}

async function readFile(projectId, relPath) {
  if (!relPath || typeof relPath !== 'string') throw new Error('path required');
  const p = safeJoin(projectId, relPath);
  const st = await fs.stat(p);
  if (st.isDirectory()) throw new Error('Path is a directory');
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
  // An empty/'.' path resolves to the project root — that would wipe the project.
  if (!relPath || typeof relPath !== 'string') throw new Error('path required');
  const p = safeJoin(projectId, relPath);
  if (p === path.resolve(projectDir(projectId))) throw new Error('Refusing to delete project root');
  await fs.rm(p, { recursive: true, force: true });
}

async function movePath(projectId, from, to) {
  if (!from || !to) throw new Error('from and to required');
  const root = path.resolve(projectDir(projectId));
  const src = safeJoin(projectId, from);
  const dst = safeJoin(projectId, to);
  if (src === root || dst === root) throw new Error('Invalid path');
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
