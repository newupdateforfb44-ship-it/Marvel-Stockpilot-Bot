// services/workerClient.js — talks to the separate worker service
// WORKER_URL + WORKER_SECRET must be set in env. In dev without a worker,
// returns a clear "not configured" result rather than faking success.
const WORKER_URL = (process.env.WORKER_URL || '').replace(/\/+$/, '');
const WORKER_SECRET = process.env.WORKER_SECRET || '';

function notConfigured() {
  if (!WORKER_URL) return 'Worker service not configured (WORKER_URL)';
  if (!WORKER_SECRET) return 'Worker secret not configured (WORKER_SECRET)';
  return null;
}

async function post(path, body) {
  const nc = notConfigured();
  if (nc) return { ok: false, error: nc };
  try {
    const res = await fetch(`${WORKER_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Worker-Secret': WORKER_SECRET,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    const data = await res.json().catch(() => ({}));
    // data.ok from the worker wins; fall back to HTTP status
    return { ...data, ok: res.ok && data.ok !== false };
  } catch (e) {
    return { ok: false, error: 'Worker unreachable: ' + e.message };
  }
}

async function dispatch(payload) {
  return post('/dispatch', payload);
}

// { logs, running } or null when the worker can't be reached
async function getInfo(projectId) {
  if (notConfigured()) return null;
  try {
    const res = await fetch(`${WORKER_URL}/logs/${encodeURIComponent(projectId)}`, {
      headers: { 'X-Worker-Secret': WORKER_SECRET },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return { logs: data.logs || [], running: !!data.running, deploying: !!data.deploying };
  } catch {
    return null;
  }
}

// Live CPU/RAM of the running bot, or null
async function getStats(projectId) {
  if (notConfigured()) return null;
  try {
    const res = await fetch(`${WORKER_URL}/stats/${encodeURIComponent(projectId)}`, {
      headers: { 'X-Worker-Secret': WORKER_SECRET },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.stats || null;
  } catch {
    return null;
  }
}

async function getLogs(projectId) {
  return (await getInfo(projectId))?.logs || [];
}

module.exports = { dispatch, getLogs, getInfo, getStats };
