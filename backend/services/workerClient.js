// services/workerClient.js — talks to the separate worker service
// WORKER_URL + WORKER_SECRET must be set in env. In dev without a worker,
// returns a clear "not configured" result rather than faking success.
const WORKER_URL = process.env.WORKER_URL || '';
const WORKER_SECRET = process.env.WORKER_SECRET || '';

async function post(path, body) {
  if (!WORKER_URL) {
    return { ok: false, error: 'Worker service not configured (WORKER_URL)' };
  }
  try {
    const res = await fetch(`${WORKER_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Worker-Secret': WORKER_SECRET,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, ...data };
  } catch (e) {
    return { ok: false, error: 'Worker unreachable: ' + e.message };
  }
}

async function dispatch(payload) {
  return post('/dispatch', payload);
}

async function getLogs(projectId) {
  if (!WORKER_URL) return [];
  try {
    const res = await fetch(`${WORKER_URL}/logs/${projectId}`, {
      headers: { 'X-Worker-Secret': WORKER_SECRET },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.logs || [];
  } catch {
    return [];
  }
}

module.exports = { dispatch, getLogs };
