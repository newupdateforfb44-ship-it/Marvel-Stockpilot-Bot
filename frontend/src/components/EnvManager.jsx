import { useState } from 'react';
import { api } from '../api/client.js';
import { parseEnv } from '../lib/parseEnv.js';

const looksLikeToken = (key) => /TOKEN/i.test(key);

export default function EnvManager({ projectId, envKeys, onSaved }) {
  const [rows, setRows] = useState(
    (envKeys || []).map((k) => ({ key: k, value: '', hidden: true, saved: true }))
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [okMsg, setOkMsg] = useState(null);
  const [pasting, setPasting] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [checks, setChecks] = useState({}); // row index -> {state, text}

  const update = (i, patch) => {
    setRows((r) => r.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
    if ('value' in patch || 'key' in patch) setChecks((c) => ({ ...c, [i]: undefined }));
  };
  const addRow = () => setRows((r) => [...r, { key: '', value: '', hidden: true }]);
  const removeRow = (i) => {
    setRows((r) => r.filter((_, idx) => idx !== i));
    setChecks({});
  };

  // ---- paste a whole .env file ----
  const importPasted = () => {
    const { vars, skipped } = parseEnv(pasteText);
    if (!vars.length) {
      setError('No KEY=value lines found.');
      return;
    }
    setRows((current) => {
      const next = [...current];
      for (const { key, value } of vars) {
        const i = next.findIndex((r) => r.key === key);
        if (i >= 0) next[i] = { ...next[i], value };
        else next.push({ key, value, hidden: true });
      }
      return next;
    });
    setChecks({});
    setPasteText('');
    setPasting(false);
    setError(null);
    setOkMsg(
      `Imported ${vars.length} variable${vars.length === 1 ? '' : 's'}${skipped.length ? ` (skipped invalid line${skipped.length === 1 ? '' : 's'}: ${skipped.join(', ')})` : ''}. Press “Save env” to store them.`
    );
  };

  // ---- verify a Telegram bot token ----
  const check = async (i, rowsSnapshot = rows) => {
    const r = rowsSnapshot[i];
    if (!r) return;
    setChecks((c) => ({ ...c, [i]: { state: 'busy' } }));
    try {
      const d = await api.post(`/api/hosting/projects/${projectId}/env/check`, {
        key: r.key.trim(),
        value: r.value,
      });
      setChecks((c) => ({ ...c, [i]: { state: 'ok', text: `✓ Valid bot: @${d.bot.username}` } }));
    } catch (e) {
      setChecks((c) => ({ ...c, [i]: { state: 'err', text: e.message } }));
    }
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
      setOkMsg('Saved. Restart the bot for changes to take effect.');
      // tell the user right away if a token they just typed is wrong
      const firstToken = rows.findIndex((r) => looksLikeToken(r.key) && r.value);
      if (firstToken >= 0) check(firstToken);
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
        Saved values are never shown again. Leave a value empty to keep what's stored.
      </div>

      {rows.map((r, i) => (
        <div key={i} style={{ marginBottom: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
            <input
              placeholder="KEY"
              value={r.key}
              onChange={(e) => update(i, { key: e.target.value })}
              style={{ fontFamily: 'monospace' }}
            />
            <input
              placeholder={r.saved ? '•••••• (saved)' : 'value'}
              type={r.hidden ? 'password' : 'text'}
              value={r.value}
              onChange={(e) => update(i, { value: e.target.value })}
              style={{ fontFamily: 'monospace' }}
            />
            <button className="btn btn-ghost" onClick={() => removeRow(i)}>✕</button>
          </div>
          {looksLikeToken(r.key) && (r.value || r.saved) && (
            <div style={{ marginTop: 4, fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                className="btn btn-ghost"
                style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                onClick={() => check(i)}
                disabled={checks[i]?.state === 'busy'}
              >
                {checks[i]?.state === 'busy' ? 'Checking…' : 'Check token'}
              </button>
              {checks[i]?.text && (
                <span style={{ color: checks[i].state === 'ok' ? '#3fb950' : '#f85149' }}>{checks[i].text}</span>
              )}
            </div>
          )}
        </div>
      ))}

      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <button className="btn btn-ghost" onClick={addRow}>＋ Add</button>
        <button className="btn btn-ghost" onClick={() => setPasting((v) => !v)}>
          {pasting ? 'Cancel paste' : '📋 Paste .env'}
        </button>
        <button className="btn" onClick={save} disabled={saving}>
          {saving ? 'Saving...' : 'Save env'}
        </button>
      </div>

      {pasting && (
        <div style={{ marginTop: 12 }}>
          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={8}
            placeholder={'BOT_TOKEN=123456:ABC...\nCHAT_ID=12345\n# comments are ignored'}
            style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }}
          />
          <button className="btn" style={{ marginTop: 8 }} onClick={importPasted} disabled={!pasteText.trim()}>
            Import variables
          </button>
        </div>
      )}

      {error && <div style={{ color: '#f85149', marginTop: 12 }}>{error}</div>}
      {okMsg && <div style={{ color: '#3fb950', marginTop: 12 }}>{okMsg}</div>}
    </div>
  );
}
