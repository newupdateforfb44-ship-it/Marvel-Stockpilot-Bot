// services/detectService.js — runtime + entry detection
const storage = require('./storageService');

const NODE_ENTRIES = ['index.js', 'app.js', 'bot.js', 'main.js', 'server.js'];
const PY_ENTRIES = ['main.py', 'bot.py', 'app.py'];

async function detect(projectId) {
  const tree = await storage.listTree(projectId, '.');
  const paths = tree.map((t) => t.path);

  const hasPackage = paths.includes('package.json');
  const hasRequirements = paths.includes('requirements.txt');

  let runtime = 'unknown';
  let startCommand = '';
  let installCommand = '';
  let mainFile = '';

  if (hasPackage) {
    runtime = 'node';
    installCommand = 'npm install';
    const entry = NODE_ENTRIES.find((f) => paths.includes(f));
    if (entry) {
      mainFile = entry;
      startCommand = `node ${entry}`;
    }
  } else if (hasRequirements) {
    runtime = 'python';
    installCommand = 'pip install -r requirements.txt';
    const entry = PY_ENTRIES.find((f) => paths.includes(f));
    if (entry) {
      mainFile = entry;
      startCommand = `python ${entry}`;
    }
  }

  // Only report what we actually found, so callers can merge without wiping
  // the user's existing settings with empty strings.
  const out = {};
  if (runtime !== 'unknown') out.runtime = runtime;
  if (startCommand) out.startCommand = startCommand;
  if (installCommand) out.installCommand = installCommand;
  if (mainFile) out.mainFile = mainFile;
  return out;
}

module.exports = { detect };
