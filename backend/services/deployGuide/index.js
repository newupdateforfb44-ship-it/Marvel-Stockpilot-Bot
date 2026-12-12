// services/deployGuide/index.js — ZIP in, scan + per-host guides + fixes out. No AI, no network.
const { readZip } = require('./zipReader');
const { writeZip } = require('./zipWriter');
const { scanFiles, wantRead, commonRoot } = require('./scanner');
const { buildGuides } = require('./hosts');
const { buildFixes, describeFixes, isJunk, notesMarkdown } = require('./fixer');

const MAX_ZIP_BYTES = 25 * 1024 * 1024;
const FIX_MAX_FILE = 25 * 1024 * 1024;
const FIX_MAX_TOTAL = 100 * 1024 * 1024;

function checkSize(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error('Empty file');
  if (buffer.length > MAX_ZIP_BYTES) throw new Error('ZIP too large (25MB max). Remove node_modules, build output and media, then zip again.');
}

function stripPrefix(files) {
  const prefix = commonRoot(files.map((f) => f.path));
  return { prefix, files: files.map((f) => ({ ...f, path: prefix ? f.path.slice(prefix.length) : f.path })).filter((f) => f.path) };
}

function analyzeZip(buffer, zipName = '') {
  checkSize(buffer);
  const { files, skipped, totalEntries } = readZip(buffer, { shouldRead: wantRead });
  const scan = scanFiles(files, { zipName, skipped, totalEntries });
  const hosts = buildGuides(scan);
  const fixes = describeFixes(buildFixes(stripPrefix(files).files, scan), scan);
  return { scan, hosts, fixes };
}

/**
 * Apply the chosen fixes and return a new ZIP.
 * Returns { zip: Buffer, filename, applied: [{id,title,changes}], remaining: [warning], fileCount }
 */
function fixZip(buffer, zipName = '', { hostId = '', fixIds = [] } = {}) {
  checkSize(buffer);
  const wanted = new Set(fixIds);
  const dropJunk = wanted.has('remove-junk');
  const raw = readZip(buffer, { shouldRead: (p) => !(dropJunk && isJunk(p)), maxFileBytes: FIX_MAX_FILE, maxTotalBytes: FIX_MAX_TOTAL });
  const unreadable = raw.files.filter((f) => !f.data && !(dropJunk && isJunk(f.path)));
  if (unreadable.length) throw new Error(`Cannot repack: "${unreadable[0].path}" could not be read (too large, encrypted or unsupported). Remove it from the ZIP and try again.`);

  const { prefix, files } = stripPrefix(raw.files);
  const scan = scanFiles(files, { zipName, skipped: raw.skipped, totalEntries: raw.totalEntries });
  const hostGuide = hostId ? buildGuides(scan).find((h) => h.id === hostId) || null : null;
  const fixes = buildFixes(files, scan);

  const map = new Map(files.map((f) => [f.path, f.data]));
  const applied = [];
  const run = (fix, ctx) => {
    const changes = fix.run(map, ctx);
    applied.push({ id: fix.id, title: fix.title, changes: changes && changes.length ? changes : ['nothing needed changing'] });
  };
  for (const fix of fixes) {
    if (!wanted.has(fix.id) || fix.id === 'deploy-notes') continue;
    if (fix.needsHost && !hostGuide) { applied.push({ id: fix.id, title: fix.title, changes: ['skipped: no host was chosen'] }); continue; }
    run(fix, { hostGuide });
  }

  // re-scan the result so the user sees what is still left
  const after = [...map].map(([path, data]) => ({ path, size: data.length, data }));
  const rescan = scanFiles(after, { zipName });
  const remaining = rescan.warnings.filter((w) => w.level !== 'info');
  const notes = fixes.find((f) => f.id === 'deploy-notes');
  if (notes && wanted.has('deploy-notes')) {
    map.set('DEPLOY-NOTES.md', Buffer.from(notesMarkdown(rescan, { hostGuide, applied, remaining })));
    applied.push({ id: 'deploy-notes', title: notes.title, changes: ['added DEPLOY-NOTES.md'] });
  }

  const out = [...map.keys()].sort().map((p) => ({ path: prefix + p, data: map.get(p) }));
  const base = String(zipName || 'project').replace(/\.zip$/i, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 60) || 'project';
  return { zip: writeZip(out), filename: `${base}-fixed.zip`, applied, remaining, fileCount: out.length };
}

module.exports = { analyzeZip, fixZip, MAX_ZIP_BYTES };
