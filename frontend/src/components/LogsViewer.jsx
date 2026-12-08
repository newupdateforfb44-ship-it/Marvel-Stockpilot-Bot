import { useEffect, useState } from 'react';
import { api } from '../api/client.js';

export default function LogsViewer({ projectId }) {
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState(null);

  const load = () => {
    api
      .get(`/api/hosting/projects/${projectId}/logs`)
      .then((d) => setLogs(d.logs || []))
      .catch((e) => setError(e.message));
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [projectId]);

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <button className="btn btn-ghost" onClick={load}>↻ Refresh</button>
        <button
          className="btn btn-ghost"
          onClick={() => navigator.clipboard?.writeText(logs.map((l) => l.line).join('\n'))}
        >
          Copy
        </button>
      </div>
      {error && <div style={{ color: '#f85149', marginBottom: 8 }}>{error}</div>}
      {logs.length === 0 ? (
        <div className="state">
          No logs yet. Start the bot or configure WORKER_URL on backend.
        </div>
      ) : (
        <pre
          className="card"
          style={{ maxHeight: '60vh', overflow: 'auto', fontSize: 11, lineHeight: 1.4 }}
        >
          {logs.map((l, i) => (
            <div
              key={i}
              style={{ color: l.stream === 'stderr' ? '#f85149' : 'inherit' }}
            >
              {new Date(l.ts).toLocaleTimeString()} {l.line}
            </div>
          ))}
        </pre>
      )}
    </div>
  );
}
