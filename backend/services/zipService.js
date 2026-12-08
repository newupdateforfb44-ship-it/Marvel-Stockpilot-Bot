// services/zipService.js — safe ZIP upload + extraction
const AdmZip = require('adm-zip');
const path = require('path');
const storage = require('./storageService');

const MAX_ZIP_SIZE = 25 * 1024 * 1024;     // 25MB
const MAX_UNCOMPRESSED = 200 * 1024 * 1024; // 200MB bomb guard
const MAX_ENTRIES = 5000;

function assertSafeName(name) {
  if (!name || name.includes('\0')) throw new Error('Invalid entry name');
  const norm = path.posix.normalize(name);
  if (norm.startsWith('../') || norm.includes('/../') || path.isAbsolute(norm)) {
    throw new Error(`Unsafe path in zip: ${name}`);
  }
  return norm;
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

  let totalUncompressed = 0;
  for (const e of entries) {
    if (e.header.size) totalUncompressed += e.header.size;
    if (totalUncompressed > MAX_UNCOMPRESSED) {
      throw new Error('ZIP decompression too large');
    }
    assertSafeName(e.entryName);
  }

  await storage.ensureProjectDir(projectId);

  for (const e of entries) {
    const safeName = assertSafeName(e.entryName);
    if (e.isDirectory) continue;
    const target = storage.safeJoin(projectId, safeName);
    const content = e.getData();
    const fs = require('fs').promises;
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content);
  }

  return { files: entries.filter((e) => !e.isDirectory).length };
}

module.exports = { extractZip, MAX_ZIP_SIZE };
