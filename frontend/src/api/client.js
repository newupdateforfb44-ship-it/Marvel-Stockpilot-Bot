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

// multipart upload that returns a file (blob) instead of JSON
async function uploadBlob(path, formData) {
  const initData = getInitData();
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: initData ? { 'X-Telegram-Init-Data': initData } : {},
    body: formData,
  });
  if (!res.ok) {
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename="?([^";]+)"?/);
  let summary = null;
  try { summary = JSON.parse(decodeURIComponent(res.headers.get('X-Fix-Summary') || '')); } catch { summary = null; }
  return { blob: await res.blob(), filename: m ? m[1] : 'fixed.zip', summary };
}

export const api = {
  upload,
  uploadBlob,
  get: (p) => request(p),
  post: (p, body) => request(p, { method: 'POST', body }),
  put: (p, body) => request(p, { method: 'PUT', body }),
  patch: (p, body) => request(p, { method: 'PATCH', body }),
  del: (p) => request(p, { method: 'DELETE' }),
};
