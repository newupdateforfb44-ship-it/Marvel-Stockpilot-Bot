import { useState } from 'react';
import { api } from '../api/client.js';

export default function EnvManager({ projectId, envKeys, onSaved }) {
  const [rows, setRows] = useState(
    (envKeys || []).map((k) => ({ key: k, value: '', hidden: true }))
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [okMsg, setOkMsg] = useState(null);

  const update = (i, patch) => {
    setRows((r) => r.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
  };

  const addRow = () => {
    setRows((r) => [...r, { key: '', value: '', hidden: true }]);
  };

  const removeRow = (i) => {
    setRows((r) => r.filter((_, idx) => idx !== i));
  };

  const save = async () => {
    setError(null);
    setOkMsg(null);
    const env = {};
    for (const r of rows) {
      if (r.key.trim()) env[r.key.trim()] = r.value;
    }
    setSaving(true);
    try {
      await api.post(`/api/hosting/projects/${projectId}/env`, { env });
      setOkMsg('Saved. Restart/rebuild for changes to take effect.');
      onSaved && onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="card" style={{ fontSize: 12, opacity: 0.7, marginBottom: 12 }}>
        Values are never returned to the browser once saved. Re-enter to update.
      </div>
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginBottom: 8 }}>
          <input
            placeholder="KEY"
            value={r.key}
            onChange={(e) => update(i, { key: e.target.value })}
            style={{ fontFamily: 'monospace' }}
          />
          <input
            placeholder="value"
            type={r.hidden ? 'password' : 'text'}
            value={r.value}
            onChange={(e) => update(i, { value: e.target.value })}
            style={{ fontFamily: 'monospace' }}
          />
          <button className="btn btn-ghost" onClick={() => removeRow(i)}>✕</button>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button className="btn btn-ghost" onClick={addRow}>＋ Add</button>
        <button className="btn" onClick={save} disabled={saving}>
          {saving ? 'Saving...' : 'Save env'}
        </button>
      </div>
      {error && <div style={{ color: '#f85149', marginTop: 12 }}>{error}</div>}
      {okMsg && <div style={{ color: '#3fb950', marginTop: 12 }}>{okMsg}</div>}
    </div>
  );
}
