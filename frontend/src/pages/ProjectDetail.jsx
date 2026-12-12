import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { haptic } from '../telegram/telegram.js';
import Loading from '../components/Loading.jsx';
import StateMessage from '../components/StateMessage.jsx';
import FileTree from '../components/FileTree.jsx';
import FileEditor from '../components/FileEditor.jsx';
import EnvManager from '../components/EnvManager.jsx';
import LogsViewer from '../components/LogsViewer.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import BackupsTab from '../components/BackupsTab.jsx';
import DeploysTab from '../components/DeploysTab.jsx';
import StatsBar from '../components/StatsBar.jsx';

const TABS = ['files', 'env', 'deploys', 'backups', 'settings', 'logs'];

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fatal, setFatal] = useState(null); // project can't be loaded at all
  const [error, setError] = useState(null); // dismissible, page stays usable
  const [busy, setBusy] = useState(null);
  const [openFile, setOpenFile] = useState(null);
  const [tab, setTab] = useState('files');
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // silent=true refreshes in the background without flashing a spinner
  const load = useCallback(
    (silent) => {
      if (!silent) setLoading(true);
      return api
        .get(`/api/hosting/projects/${id}`)
        .then((d) => alive.current && (setData(d), setFatal(null)))
        .catch((e) => alive.current && (silent ? setError(e.message) : setFatal(e.message)))
        .finally(() => alive.current && setLoading(false));
    },
    [id]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  // While a deploy is in flight, poll until the worker reports the real state
  const status = data?.project?.status;
  useEffect(() => {
    if (status !== 'deploying') return;
    const t = setInterval(() => load(true), 4000);
    return () => clearInterval(t);
  }, [status, load]);

  const action = async (act) => {
    haptic('medium');
    setBusy(act);
    setError(null);
    try {
      await api.post(`/api/hosting/projects/${id}/${act}`);
      await load(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const uploadZip = async (file) => {
    haptic('medium');
    setBusy('upload');
    setError(null);
    try {
      await api.upload(`/api/hosting/projects/${id}/upload`, (() => {
        const fd = new FormData();
        fd.append('file', file);
        return fd;
      })());
      await load(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!window.confirm('Delete this bot and all its files? This cannot be undone.')) return;
    setBusy('delete');
    try {
      await api.del(`/api/hosting/projects/${id}`);
      navigate('/hosting', { replace: true });
    } catch (e) {
      setError(e.message);
      setBusy(null);
    }
  };

  if (loading && !data) return <Loading rows={5} />;
  if (fatal) {
    return (
      <div>
        <Link to="/hosting">← Bots</Link>
        <StateMessage title="Couldn't open this bot" message={fatal} />
      </div>
    );
  }
  if (!data) return null;

  const p = data.project;
  const running = p.status === 'running' || p.status === 'deploying';

  return (
    <div>
      <Link to="/hosting" style={{ display: 'inline-block', marginBottom: 16 }}>← Bots</Link>
      <h1 className="page-title" style={{ marginBottom: 8 }}>{p.name}</h1>
      <div style={{ fontSize: 13, opacity: 0.8, marginBottom: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
        <StatusBadge status={p.status} />
        <span style={{ opacity: 0.6 }}>{p.runtime}</span>
      </div>

      <StatsBar projectId={id} running={p.status === 'running'} />

      {error && (
        <div
          className="card"
          style={{ color: '#f85149', marginBottom: 12, display: 'flex', justifyContent: 'space-between', gap: 8 }}
        >
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            style={{ background: 'transparent', border: 'none', color: 'inherit' }}
          >
            ✕
          </button>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <button className="btn" disabled={!!busy || running} onClick={() => action('start')}>
          {busy === 'start' ? '…' : '▶ Start'}
        </button>
        <button className="btn btn-ghost" disabled={!!busy || !running} onClick={() => action('stop')}>
          {busy === 'stop' ? '…' : '■ Stop'}
        </button>
        <button className="btn btn-ghost" disabled={!!busy} onClick={() => action('restart')}>
          {busy === 'restart' ? '…' : '↻ Restart'}
        </button>
        <button className="btn btn-ghost" disabled={!!busy} onClick={() => action('rebuild')}>
          {busy === 'rebuild' ? '…' : '⟳ Reinstall & run'}
        </button>
      </div>

      <div style={{ marginBottom: 16 }}>
        <label className="btn btn-ghost" style={{ cursor: 'pointer' }}>
          {busy === 'upload' ? 'Uploading…' : '⬆ Upload ZIP'}
          <input
            type="file"
            accept=".zip"
            style={{ display: 'none' }}
            disabled={!!busy}
            onChange={(e) => {
              const f = e.target.files[0];
              e.target.value = ''; // allow re-selecting the same file
              if (f) uploadZip(f);
            }}
          />
        </label>
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 12, borderBottom: '1px solid rgba(255,255,255,0.1)', overflowX: 'auto' }}>
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              background: 'transparent',
              border: 'none',
              padding: '10px 14px',
              color: tab === t ? 'var(--tg-link)' : 'var(--tg-hint)',
              borderBottom: tab === t ? '2px solid var(--tg-link)' : '2px solid transparent',
              fontWeight: 600,
              textTransform: 'capitalize',
            }}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'files' &&
        (openFile ? (
          <FileEditor
            projectId={id}
            path={openFile}
            onClose={() => setOpenFile(null)}
            onSaved={() => load(true)}
          />
        ) : (
          <FileTree
            projectId={id}
            tree={data.tree}
            onOpenFile={setOpenFile}
            onRefresh={() => load(true)}
          />
        ))}

      {tab === 'env' && (
        <EnvManager
          key={(data.envKeys || []).join(',')}
          projectId={id}
          envKeys={data.envKeys}
          onSaved={() => load(true)}
        />
      )}

      {tab === 'deploys' && <DeploysTab project={p} onChanged={() => load(true)} />}

      {tab === 'backups' && (
        <BackupsTab
          projectId={id}
          maxBackups={data.limits?.maxBackups ?? 1}
          onRestored={() => load(true)}
        />
      )}

      {tab === 'settings' && (
        <SettingsForm project={p} limits={data.limits} onSaved={() => load(true)} onDelete={remove} deleting={busy === 'delete'} />
      )}

      {tab === 'logs' && <LogsViewer projectId={id} />}
    </div>
  );
}

function SettingsForm({ project, limits, onSaved, onDelete, deleting }) {
  const [form, setForm] = useState({
    name: project.name || '',
    runtime: project.runtime || 'node',
    startCommand: project.startCommand || '',
    installCommand: project.installCommand || '',
    autoRestart: project.autoRestart !== false,
    scheduledRestartHours: project.scheduledRestartHours || 0,
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const canSchedule = !!limits?.scheduledRestart;

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await api.patch(`/api/hosting/projects/${project.id}`, {
        ...form,
        scheduledRestartHours: Number(form.scheduledRestartHours),
      });
      setMsg({ ok: true, text: 'Saved. Restart the bot to apply.' });
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const label = { fontSize: 12, opacity: 0.6, margin: '12px 0 4px', display: 'block' };

  return (
    <div>
      <label style={label}>Name</label>
      <input value={form.name} onChange={set('name')} maxLength={60} />
      <label style={label}>Runtime</label>
      <select value={form.runtime} onChange={set('runtime')}>
        <option value="node">Node.js</option>
        <option value="python">Python</option>
      </select>
      <label style={label}>Install command</label>
      <input value={form.installCommand} onChange={set('installCommand')} style={{ fontFamily: 'monospace' }} />
      <label style={label}>Start command</label>
      <input value={form.startCommand} onChange={set('startCommand')} style={{ fontFamily: 'monospace' }} />
      <div style={{ fontSize: 12, opacity: 0.6, marginTop: 8 }}>
        Allowed commands: node, npm, npx, python, python3, pip.
      </div>
      <label style={{ ...label, display: 'flex', gap: 8, alignItems: 'center', opacity: 1, fontSize: 14, marginTop: 16 }}>
        <input
          type="checkbox"
          checked={form.autoRestart}
          onChange={(e) => setForm((f) => ({ ...f, autoRestart: e.target.checked }))}
          style={{ width: 'auto' }}
        />
        Auto-restart if the bot crashes (and message me)
      </label>
      <label style={label}>
        Scheduled restart {canSchedule ? '' : '(Pro plan)'}
      </label>
      <select
        value={form.scheduledRestartHours}
        onChange={set('scheduledRestartHours')}
        disabled={!canSchedule}
      >
        <option value={0}>Off</option>
        <option value={3}>Every 3 hours</option>
        <option value={6}>Every 6 hours</option>
        <option value={12}>Every 12 hours</option>
        <option value={24}>Every 24 hours</option>
      </select>
      <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        <button className="btn" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save settings'}
        </button>
        <button className="btn btn-ghost" onClick={onDelete} disabled={deleting} style={{ color: '#f85149' }}>
          {deleting ? 'Deleting…' : 'Delete bot'}
        </button>
      </div>
      {msg && (
        <div style={{ marginTop: 12, color: msg.ok ? '#3fb950' : '#f85149' }}>{msg.text}</div>
      )}
    </div>
  );
}
