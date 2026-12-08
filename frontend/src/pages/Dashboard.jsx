import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import Loading from '../components/Loading.jsx';
import StateMessage from '../components/StateMessage.jsx';

const shortcuts = [
  { label: 'Create Bot', path: '/hosting/new', icon: '＋' },
  { label: 'API Lab', path: '/apilab', icon: '⇄' },
  { label: 'Website Lookup', path: '/tools/website', icon: '🌐' },
  { label: 'Code Utilities', path: '/tools/code', icon: '{ }' },
];

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    api
      .get('/api/dashboard')
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading rows={4} />;
  if (error) return <StateMessage title="Couldn't load dashboard" message={error} />;

  const name = user?.firstName || 'developer';

  return (
    <div>
      <h1 className="page-title">Hey, {name} 👋</h1>

      <div style={{ marginBottom: 20 }}>
        <input placeholder="Search tools, bots, anything..." />
      </div>

      <h2 style={{ fontSize: 15, margin: '0 0 12px', opacity: 0.7 }}>
        Quick actions
      </h2>
      <div className="card-grid" style={{ marginBottom: 24 }}>
        {shortcuts.map((s) => (
          <a key={s.path} href={s.path} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
            <div style={{ fontSize: 22, marginBottom: 8 }}>{s.icon}</div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{s.label}</div>
          </a>
        ))}
      </div>

      <h2 style={{ fontSize: 15, margin: '0 0 12px', opacity: 0.7 }}>
        Your bots
      </h2>
      {data.botsOverview.length === 0 ? (
        <StateMessage
          title="No bots yet"
          message="Create your first hosted Telegram bot to get started."
        />
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {data.botsOverview.map((b) => (
            <div key={b.id} className="card">
              {b.name} — {b.status}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
