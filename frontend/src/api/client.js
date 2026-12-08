// api/client.js — fetch wrapper that attaches Telegram initData
import { getInitData } from '../telegram/telegram.js';

const BASE = import.meta.env.VITE_API_URL || '';

async function request(path, { method = 'GET', body, headers = {} } = {}) {
  const initData = getInitData();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(initData ? { 'X-Telegram-Init-Data': initData } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// multipart upload (no JSON Content-Type — the browser sets the boundary)
async function upload(path, formData) {
  const initData = getInitData();
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: initData ? { 'X-Telegram-Init-Data': initData } : {},
    body: formData,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  upload,
  get: (p) => request(p),
  post: (p, body) => request(p, { method: 'POST', body }),
  put: (p, body) => request(p, { method: 'PUT', body }),
  patch: (p, body) => request(p, { method: 'PATCH', body }),
  del: (p) => request(p, { method: 'DELETE' }),
};
