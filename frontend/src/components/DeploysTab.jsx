import { useEffect, useState, useCallback } from 'react';
import { api } from '../api/client.js';
import { haptic } from '../telegram/telegram.js';

const SOURCE_LABEL = { zip: '⬆ ZIP upload', github: '🐙 GitHub', restore: '♻ Backup restore', rollback: '⏪ Rollback' };

function fmtSize(n) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export default function DeploysTab({ project, onChanged }) {
  const id = project.id;
  const [list, setList] = useState(null);
  const [repo, setRepo] = useState(project.github?.repo || '');
  const [branch, setBranch] = useState(project.github?.branch || '');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);

  const load = useCallback(() => {
    api
      .get(`/api/hosting/projects/${id}/deployments`)
      .then((d) => setList(d.deployments))
      .catch((e) => setMsg({ ok: false, text: e.message }));
  }, [id]);
  useEffect(load, [load]);

  const importRepo = async () => {
    if (!window.confirm('This replaces ALL files in this bot with the repository contents. Your current files are kept in the history so you can roll back. Continue?')) return;
    setBusy('github');
    setMsg(null);
    try {
      const d = await api.post(`/api/hosting/projects/${id}/github`, { repo, branch, token });
      haptic('success');
      setToken('');
      const found = d.detected?.startCommand ? ` Detected start command: ${d.detected.startCommand}.` : '';
      setMsg({ ok: true, text: `Imported.${found} Press “Reinstall & run” to deploy.` });
      load();
      onChanged();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(null);
    }
  };

  const rollback = async (d) => {
    if (!window.confirm(`Roll back to the version from ${new Date(d.ts).toLocaleString()}? The bot restarts if it is running.`)) return;
    setBusy(d.id);
    setMsg(null);
    try {
      const r = await api.post(`/api/hosting/projects/${id}/deployments/${d.id}/rollback`);
      haptic('success');
      setMsg({ ok: true, text: r.restarted ? 'Rolled back and restarting.' : 'Rolled back. Start the bot to run this version.' });
      load();
      onChanged();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(null);
    }
  };

  const label = { fontSize: 12, opacity: 0.6, margin: '10px 0 4px', display: 'block' };

  return (
    <div>
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>Deploy from GitHub</div>
        <div style={{ fontSize: 12, opacity: 0.6 }}>
          {project.github ? `Linked to ${project.github.repo}${project.github.branch ? '@' + project.github.branch : ''}.` : 'Paste a repo link to import it.'}
        </div>
        <label style={label}>Repository</label>
        <input placeholder="https://github.com/owner/repo" value={repo} onChange={(e) => setRepo(e.target.value)} />
        <label style={label}>Branch (optional)</label>
        <input placeholder="default branch" value={branch} onChange={(e) => setBranch(e.target.value)} />
        <label style={label}>Access token (private repos only, not stored)</label>
        <input type="password" placeholder="github_pat_…" value={token} onChange={(e) => setToken(e.target.value)} />
        <button className="btn" style={{ marginTop: 12 }} onClick={importRepo} disabled={!repo.trim() || !!busy}>
          {busy === 'github' ? 'Downloading…' : project.github && repo === project.github.repo ? '⟳ Pull latest' : 'Import repository'}
        </button>
      </div>

      {msg && <div style={{ marginBottom: 12, color: msg.ok ? '#3fb950' : '#f85149' }}>{msg.text}</div>}

      <div style={{ fontWeight: 600, margin: '8px 0' }}>History</div>
      {list && list.length === 0 && <div className="state">No deployments yet. Upload a ZIP or import from GitHub.</div>}
      <div style={{ display: 'grid', gap: 8 }}>
        {(list || []).map((d, i) => (
          <div key={d.id} className="card" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                {SOURCE_LABEL[d.source] || d.source} {i === 0 && <span style={{ color: '#3fb950', fontSize: 12 }}>· current</span>}
              </div>
              <div style={{ fontSize: 12, opacity: 0.6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {new Date(d.ts).toLocaleString()} · {fmtSize(d.size)}{d.note ? ` · ${d.note}` : ''}
              </div>
            </div>
            {i > 0 && (
              <button className="btn btn-ghost" style={{ minHeight: 36 }} disabled={!!busy} onClick={() => rollback(d)}>
                {busy === d.id ? '…' : 'Roll back'}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
