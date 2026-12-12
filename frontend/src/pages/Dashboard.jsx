import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import Loading from '../components/Loading.jsx';
import StateMessage from '../components/StateMessage.jsx';

const shortcuts = [
  { label: 'My Bots', path: '/hosting', icon: '🤖' },
  { label: 'API Lab', path: '/apilab', icon: '⇄' },
  { label: 'Website Lookup', path: '/tools?q=http', icon: '🌐' },
  { label: 'Code Utilities', path: '/tools?q=json', icon: '{ }' },
];

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h1 className="page-title" style={{ margin: 0 }}>Hey, {name} 👋</h1>
        <Link to="/notifications" style={{ fontSize: 22, textDecoration: 'none', position: 'relative' }}>
          🔔
          {data.unread > 0 && (
            <span style={{ position: 'absolute', top: -6, right: -8, background: '#f85149', color: '#fff', borderRadius: 10, fontSize: 10, padding: '1px 5px', fontWeight: 700 }}>
              {data.unread}
            </span>
          )}
        </Link>
      </div>

      <div style={{ marginBottom: 20 }}>
        <input
          placeholder="Search tools…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && search.trim() && navigate(`/tools?q=${encodeURIComponent(search.trim())}`)}
        />
      </div>

      <h2 style={{ fontSize: 15, margin: '0 0 12px', opacity: 0.7 }}>
        Quick actions
      </h2>
      <div className="card-grid" style={{ marginBottom: 24 }}>
        {shortcuts.map((s) => (
          <Link key={s.path} to={s.path} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
            <div style={{ fontSize: 22, marginBottom: 8 }}>{s.icon}</div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{s.label}</div>
          </Link>
        ))}
      </div>

      <h2 style={{ fontSize: 15, margin: '0 0 12px', opacity: 0.7 }}>
        Your bots{data.usage ? ` (${data.usage.bots}/${data.usage.limit} · ${data.usage.plan})` : ''}
      </h2>
      {data.botsOverview.length === 0 ? (
        <StateMessage
          title="No bots yet"
          message="Create your first hosted Telegram bot to get started."
        />
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {data.botsOverview.map((b) => (
            <Link key={b.id} to={`/hosting/${b.id}`} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
              {b.name} — {b.status}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
