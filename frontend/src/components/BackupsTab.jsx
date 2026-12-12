import { useEffect, useState, useCallback } from 'react';
import { api } from '../api/client.js';
import { haptic } from '../telegram/telegram.js';

function fmtSize(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export default function BackupsTab({ projectId, maxBackups, onRestored }) {
  const [backups, setBackups] = useState(null);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);

  const load = useCallback(() => {
    api
      .get(`/api/hosting/projects/${projectId}/backups`)
      .then((d) => setBackups(d.backups))
      .catch((e) => setMsg({ ok: false, text: e.message }));
  }, [projectId]);

  useEffect(load, [load]);

  const run = async (key, fn, okText) => {
    setBusy(key);
    setMsg(null);
    try {
      await fn();
      haptic('success');
      if (okText) setMsg({ ok: true, text: okText });
      load();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(null);
    }
  };

  const create = () =>
    run('create', () => api.post(`/api/hosting/projects/${projectId}/backups`), 'Backup created.');

  const restore = (b) => {
    if (!window.confirm('Replace the current files with this backup? Your current files are saved as a new backup first. Restart the bot afterwards.')) return;
    run(
      b.id,
      async () => {
        await api.post(`/api/hosting/projects/${projectId}/backups/${b.id}/restore`);
        onRestored && onRestored();
      },
      'Restored. Restart the bot to apply.'
    );
  };

  const remove = (b) => {
    if (!window.confirm('Delete this backup?')) return;
    run(b.id, () => api.del(`/api/hosting/projects/${projectId}/backups/${b.id}`));
  };

  return (
    <div>
      <div className="card" style={{ fontSize: 12, opacity: 0.7, marginBottom: 12 }}>
        Snapshots of your bot's files (not env vars). {backups ? `${backups.length}/${maxBackups} used.` : ''}
      </div>
      <button className="btn" onClick={create} disabled={!!busy || (backups && backups.length >= maxBackups)}>
        {busy === 'create' ? 'Creating…' : '＋ Create backup'}
      </button>
      {msg && <div style={{ marginTop: 12, color: msg.ok ? '#3fb950' : '#f85149' }}>{msg.text}</div>}
      <div style={{ display: 'grid', gap: 8, marginTop: 16 }}>
        {backups && backups.length === 0 && <div className="state">No backups yet.</div>}
        {(backups || []).map((b) => (
          <div key={b.id} className="card" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{new Date(b.createdAt).toLocaleString()}</div>
              <div style={{ fontSize: 12, opacity: 0.6 }}>{fmtSize(b.size)}</div>
            </div>
            <button className="btn btn-ghost" style={{ minHeight: 36 }} disabled={!!busy} onClick={() => restore(b)}>
              {busy === b.id ? '…' : 'Restore'}
            </button>
            <button className="btn btn-ghost" style={{ minHeight: 36, color: '#f85149' }} disabled={!!busy} onClick={() => remove(b)}>
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
