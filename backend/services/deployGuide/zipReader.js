// services/deployGuide/zipReader.js — tiny, dependency-free ZIP reader.
//
// The Deploy Advisor only needs to LOOK at a project, never extract it to disk,
// so this reads the central directory and inflates entries in memory with
// Node's built-in zlib. Everything is capped: entry count, per-file size and
// total bytes actually inflated (headers can lie about sizes).
const zlib = require('zlib');

const MAX_ENTRIES = 8000;
const MAX_FILE_BYTES = 512 * 1024;        // we only read source/config files, never big assets
const MAX_TOTAL_BYTES = 40 * 1024 * 1024; // total inflated bytes we are willing to read

const SIG_EOCD = 0x06054b50;
const SIG_CEN = 0x02014b50;
const SIG_LOC = 0x04034b50;

function cleanName(raw) {
  const n = String(raw).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!n || n.includes('\0')) return null;
  const parts = n.split('/');
  if (parts.some((p) => p === '..')) return null; // we never write to disk, but drop it anyway
  return n;
}

function findEocd(buf) {
  const min = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === SIG_EOCD) return i;
  }
  return -1;
}

/**
 * Returns { files: [{ path, size, data|null }], skipped: [{path, reason}], totalEntries }
 * `data` is a Buffer for entries we read, null when the entry was too large / unsupported.
 */
function readZip(buf, { shouldRead = () => true, maxFileBytes = MAX_FILE_BYTES, maxTotalBytes = MAX_TOTAL_BYTES } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new Error('Not a valid ZIP file');
  const eocd = findEocd(buf);
  if (eocd < 0) throw new Error('Not a valid ZIP file (or it is corrupted)');

  const total = buf.readUInt16LE(eocd + 10);
  const cenSize = buf.readUInt32LE(eocd + 12);
  let off = buf.readUInt32LE(eocd + 16);
  if (total === 0xffff || off === 0xffffffff || cenSize === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported. Re-zip the project normally.');
  }
  if (total > MAX_ENTRIES) throw new Error(`ZIP has too many files (${total}). Remove node_modules and build folders, then zip again.`);

  const files = [];
  const skipped = [];
  let inflated = 0;

  for (let i = 0; i < total; i++) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== SIG_CEN) throw new Error('ZIP directory is damaged');
    const flags = buf.readUInt16LE(off + 8);
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const usize = buf.readUInt32LE(off + 24);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const rawName = buf.slice(off + 46, off + 46 + nameLen).toString((flags & 0x800) ? 'utf8' : 'latin1');
    off += 46 + nameLen + extraLen + commentLen;

    const name = cleanName(rawName);
    if (!name) { skipped.push({ path: rawName, reason: 'unsafe name' }); continue; }
    if (name.endsWith('/')) continue; // directory
    if (name.startsWith('__MACOSX/') || name.endsWith('.DS_Store')) continue;

    const entry = { path: name, size: usize, data: null };
    files.push(entry);

    if (!shouldRead(name, usize)) continue;
    if (flags & 1) { skipped.push({ path: name, reason: 'encrypted' }); continue; }
    if (usize > maxFileBytes) { skipped.push({ path: name, reason: 'too large to scan' }); continue; }
    if (inflated + usize > maxTotalBytes) { skipped.push({ path: name, reason: 'scan budget reached' }); continue; }

    try {
      if (localOff + 30 > buf.length || buf.readUInt32LE(localOff) !== SIG_LOC) throw new Error('bad local header');
      const lName = buf.readUInt16LE(localOff + 26);
      const lExtra = buf.readUInt16LE(localOff + 28);
      const start = localOff + 30 + lName + lExtra;
      const raw = buf.slice(start, start + csize);
      let data;
      if (method === 0) data = raw;
      else if (method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: maxFileBytes + 1 });
      else { skipped.push({ path: name, reason: `unsupported compression (${method})` }); continue; }
      if (data.length > maxFileBytes) { skipped.push({ path: name, reason: 'too large to scan' }); continue; }
      inflated += data.length;
      entry.data = data;
    } catch (e) {
      skipped.push({ path: name, reason: 'could not be read' });
    }
  }
  return { files, skipped, totalEntries: total };
}

module.exports = { readZip, MAX_ENTRIES, MAX_FILE_BYTES, MAX_TOTAL_BYTES };
