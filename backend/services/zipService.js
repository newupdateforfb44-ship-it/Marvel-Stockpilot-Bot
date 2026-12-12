// services/zipService.js — safe ZIP upload + extraction (+ archive builder for the worker)
const path = require('path');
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

async function extractZip(projectId, zipBuffer, { stripRoot = true } = {}) {
  if (zipBuffer.length > MAX_ZIP_SIZE) {
    throw new Error('ZIP too large');
  }

  const AdmZip = require('adm-zip'); // lazy: only needed when zips are handled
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

  const prefix = stripRoot ? commonRootPrefix(names) : '';
  await storage.ensureProjectDir(projectId);

  let written = 0; // real bytes — declared sizes in a zip header can lie
  const out = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.isDirectory) continue;
    let rel = names[i];
    if (prefix && rel.startsWith(prefix)) rel = rel.slice(prefix.length);
    if (!rel) continue;
    const content = e.getData();
    written += content.length;
    if (written > MAX_UNCOMPRESSED) throw new Error('ZIP decompression too large');
    out.push({ path: rel, data: content });
  }
  await storage.writeFilesBulk(projectId, out);

  return { files: out.length };
}

// Zip a project so the worker (separate service) can pull it over HTTP.
async function buildArchive(projectId) {
  const AdmZip = require('adm-zip');
  const zip = new AdmZip();
  for (const f of await storage.readAllFiles(projectId)) zip.addFile(f.path, f.data);
  return zip.toBuffer();
}

module.exports = { extractZip, buildArchive, MAX_ZIP_SIZE };
