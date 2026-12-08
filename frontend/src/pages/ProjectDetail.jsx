import { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { haptic } from '../telegram/telegram.js';
import Loading from '../components/Loading.jsx';
import StateMessage from '../components/StateMessage.jsx';
import FileTree from '../components/FileTree.jsx';
import FileEditor from '../components/FileEditor.jsx';
import EnvManager from '../components/EnvManager.jsx';
import LogsViewer from '../components/LogsViewer.jsx';

export default function ProjectDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [openFile, setOpenFile] = useState(null);
  const [tab, setTab] = useState('files');

  const load = useCallback(() => {
    setLoading(true);
    api
      .get(`/api/hosting/projects/${id}`)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(load, [load]);

  const action = async (act) => {
    haptic('medium');
    try {
      await api.post(`/api/hosting/projects/${id}/${act}`);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const uploadZip = async (file) => {
    haptic('medium');
    const fd = new FormData();
    fd.append('file', file);
    const initData = (await import('../telegram/telegram.js')).getInitData();
    try {
      const res = await fetch(`/api/hosting/projects/${id}/upload`, {
        method: 'POST',
        headers: { 'X-Telegram-Init-Data': initData },
        body: fd,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  if (loading) return <Loading rows={5} />;
  if (error) return <StateMessage title="Error" message={error} />;
  if (!data) return null;

  const p = data.project;

  return (
    <div>
      <Link to="/hosting" style={{ display: 'inline-block', marginBottom: 16 }}>← Back</Link>
      <h1 className="page-title" style={{ marginBottom: 8 }}>{p.name}</h1>
      <div style={{ fontSize: 13, opacity: 0.6, marginBottom: 16 }}>
        {p.runtime} · status: {p.status}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <button className="btn" onClick={() => action('start')}>▶ Start</button>
        <button className="btn btn-ghost" onClick={() => action('stop')}>■ Stop</button>
        <button className="btn btn-ghost" onClick={() => action('restart')}>↻ Restart</button>
        <button className="btn btn-ghost" onClick={() => action('rebuild')}>⟳ Rebuild</button>
      </div>

      <div style={{ marginBottom: 16 }}>
        <label className="btn btn-ghost" style={{ cursor: 'pointer' }}>
          ⬆ Upload ZIP
          <input
            type="file"
            accept=".zip"
            style={{ display: 'none' }}
            onChange={(e) => e.target.files[0] && uploadZip(e.target.files[0])}
          />
        </label>
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 12, borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
        {['files', 'env', 'logs'].map((t) => (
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

      {tab === 'files' && (
        openFile ? (
          <FileEditor
            projectId={id}
            path={openFile}
            onClose={() => setOpenFile(null)}
            onSaved={load}
          />
        ) : (
          <FileTree
            projectId={id}
            tree={data.tree}
            onOpenFile={setOpenFile}
