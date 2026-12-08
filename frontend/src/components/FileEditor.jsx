import { useEffect, useState, useRef } from 'react';
import { api } from '../api/client.js';
import { haptic } from '../telegram/telegram.js';

export default function FileEditor({ projectId, path, onClose, onSaved }) {
  const [content, setContent] = useState('');
  const [saved, setSaved] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const timer = useRef(null);

  useEffect(() => {
    api
      .get(`/api/hosting/projects/${projectId}/files?path=${encodeURIComponent(path)}`)
      .then((d) => {
        setContent(d.content);
        setSaved(d.content);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [projectId, path]);

  // autosave after 1.5s idle
  useEffect(() => {
    if (loading || content === saved) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save(), 1500);
    return () => clearTimeout(timer.current);
  }, [content, saved, loading]);

  const save = async () => {
    if (content === saved) return;
    setSaving(true);
    try {
      await api.put(`/api/hosting/projects/${projectId}/files`, { path, content });
      setSaved(content);
      haptic('light');
      onSaved && onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const dirty = content !== saved;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <button className="btn btn-ghost" onClick={onClose}>← Files</button>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 11, opacity: 0.6 }}>
            {saving ? 'saving…' : dirty ? 'unsaved' : 'saved'}
          </span>
          <button className="btn" onClick={save} disabled={!dirty || saving}>Save</button>
        </div>
      </div>
      <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 8, fontFamily: 'monospace' }}>{path}</div>
      {loading ? (
        <div className="state">Loading...</div>
      ) : error ? (
        <div className="card" style={{ color: '#f85149' }}>{error}</div>
      ) : (
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          style={{
            width: '100%',
            minHeight: '60vh',
            fontFamily: 'monospace',
            fontSize: 13,
            lineHeight: 1.5,
            resize: 'vertical',
          }}
        />
      )}
    </div>
  );
}
