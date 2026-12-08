// services/zipService.js — safe ZIP upload + extraction (+ archive builder for the worker)
const AdmZip = require('adm-zip');
const path = require('path');
const fs = require('fs').promises;
const storage = require('./storageService');

const MAX_ZIP_SIZE = 25 * 1024 * 1024;     // 25MB
const MAX_UNCOMPRESSED = 200 * 1024 * 1024; // 200MB bomb guard
const MAX_ENTRIES = 5000;

function assertSafeName(name) {
  if (!name || name.includes('\0')) throw new Error('Invalid entry name');
  const norm = path.posix.normalize(name.replace(/\\/g, '/'));
  if (norm === '..' || norm.startsWith('../') || norm.includes('/../') || path.posix.isAbsolute(norm)) {
    throw new Error(`Unsafe path in zip: ${name}`);
  }
  return norm;
}

// GitHub-style zips wrap everything in one top-level folder
// ("repo-main/package.json"). Strip it so detection and the worker see the
// project at its root.
function commonRootPrefix(names) {
  const files = names.filter((n) => !n.endsWith('/'));
  if (!files.length) return '';
  const first = files[0].split('/')[0];
  if (!files.every((n) => n.includes('/') && n.split('/')[0] === first)) return '';
  return first + '/';
}

async function extractZip(projectId, zipBuffer) {
  if (zipBuffer.length > MAX_ZIP_SIZE) {
    throw new Error('ZIP too large');
  }

  let zip;
  try {
    zip = new AdmZip(zipBuffer);
  } catch {
    throw new Error('Invalid or corrupted ZIP');
  }

  const entries = zip.getEntries();
  if (entries.length > MAX_ENTRIES) {
    throw new Error('ZIP has too many entries');
  }

  let declared = 0;
  const names = entries.map((e) => assertSafeName(e.entryName));
  for (const e of entries) {
    declared += e.header.size || 0;
    if (declared > MAX_UNCOMPRESSED) throw new Error('ZIP decompression too large');
  }

  const prefix = commonRootPrefix(names);
  await storage.ensureProjectDir(projectId);

  let written = 0; // real bytes — declared sizes in a zip header can lie
  let fileCount = 0;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.isDirectory) continue;
    let rel = names[i];
    if (prefix && rel.startsWith(prefix)) rel = rel.slice(prefix.length);
    if (!rel) continue;
    const target = storage.safeJoin(projectId, rel);
    const content = e.getData();
    written += content.length;
    if (written > MAX_UNCOMPRESSED) throw new Error('ZIP decompression too large');
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content);
    fileCount++;
  }

  return { files: fileCount };
}

// Zip a project's directory so the worker (separate service, separate disk)
// can pull it over HTTP.
async function buildArchive(projectId) {
  const zip = new AdmZip();
  const root = storage.projectDir(projectId);
  async function walk(dir, prefix) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(path.join(dir, e.name), rel);
      else if (e.isFile()) zip.addFile(rel, await fs.readFile(path.join(dir, e.name)));
    }
  }
  await walk(root, '');
  return zip.toBuffer();
}

module.exports = { extractZip, buildArchive, MAX_ZIP_SIZE };
