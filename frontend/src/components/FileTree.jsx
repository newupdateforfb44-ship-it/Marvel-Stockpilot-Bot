import { useState } from 'react';
import { api } from '../api/client.js';

export default function FileTree({ projectId, tree, onOpenFile, onRefresh }) {
  const [creating, setCreating] = useState(false);
  const [newPath, setNewPath] = useState('');

  const create = async () => {
    if (!newPath.trim()) return;
    try {
      await api.put(`/api/hosting/projects/${projectId}/files`, {
        path: newPath.trim(),
        content: '',
      });
      setNewPath('');
      setCreating(false);
      onRefresh && onRefresh();
    } catch (e) {
      window.alert(e.message);
    }
  };

  const del = async (path) => {
    if (!window.confirm(`Delete ${path}?`)) return;
    try {
      await api.del(`/api/hosting/projects/${projectId}/files?path=${encodeURIComponent(path)}`);
      onRefresh && onRefresh();
    } catch (e) {
      window.alert(e.message);
    }
  };

  return (
    <div>
      <button className="btn btn-ghost" onClick={() => setCreating(!creating)} style={{ marginBottom: 12 }}>
        ＋ New file
      </button>
      {creating && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input
            placeholder="path/to/file.js"
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
          />
          <button className="btn" onClick={create}>Create</button>
        </div>
      )}
      {!tree.length && (
        <div className="state">Project is empty. Upload a ZIP or create a file.</div>
      )}
      <div className="card" style={{ padding: 8, display: tree.length ? 'block' : 'none' }}>
        {tree.map((item) => (
          <div
            key={item.path}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 10px',
              paddingLeft: 10 + (item.path.split('/').length - 1) * 14,
              borderBottom: '1px solid rgba(255,255,255,0.05)',
              fontSize: 13,
            }}
          >
            <span style={{ opacity: 0.6 }}>{item.type === 'dir' ? '📁' : '📄'}</span>
            {item.type === 'file' ? (
              <button
                onClick={() => onOpenFile(item.path)}
                style={{ background: 'transparent', border: 'none', color: 'inherit', padding: 0, textAlign: 'left', flex: 1 }}
              >
                {item.path}
              </button>
            ) : (
              <span style={{ flex: 1 }}>{item.path}</span>
            )}
            <button
              onClick={() => del(item.path)}
              style={{ background: 'transparent', border: 'none', color: '#f85149', fontSize: 12 }}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
