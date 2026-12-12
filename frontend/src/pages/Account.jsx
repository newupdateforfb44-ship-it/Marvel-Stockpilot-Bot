import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client.js';

function Meter({ label, used, limit }) {
  const pct = Math.min(100, limit ? (used / limit) * 100 : 0);
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
        <span>{label}</span>
        <span style={{ opacity: 0.6 }}>{used} / {limit}</span>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.1)' }}>
        <div style={{ width: `${pct}%`, height: '100%', borderRadius: 3, background: pct > 90 ? '#f85149' : 'var(--tg-link)' }} />
      </div>
    </div>
  );
}

export default function Account() {
  const { user, role, isAdmin } = useAuth();
  const [acct, setAcct] = useState(null);

  useEffect(() => {
    api.get('/api/account').then(setAcct).catch(() => {});
  }, []);

  return (
    <div>
      <h1 className="page-title">Account</h1>
      <div className="card" style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 700, marginBottom: 4 }}>
          {user?.firstName} {user?.lastName}
        </div>
        {user?.username && <div style={{ opacity: 0.7 }}>@{user.username}</div>}
        <div style={{ marginTop: 12, fontSize: 13, opacity: 0.6 }}>
          Telegram ID: {user?.id} · Role: {role}
        </div>
      </div>

      {acct && (
        <div className="card" style={{ marginBottom: 12 }}>
          <div style={{ fontWeight: 700, marginBottom: 12 }}>{acct.plan.name} plan</div>
          <Meter label="Bots" {...acct.usage.bots} />
          <Meter label="Website lookups today" {...acct.usage.weblookup} />
          <Meter label="API Lab requests today" {...acct.usage.apilab} />
          <div style={{ fontSize: 12, opacity: 0.6 }}>
            Backups: up to {acct.plan.maxBackups} per bot · Scheduled restart: {acct.plan.scheduledRestart ? 'included' : 'Pro only'}
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gap: 8 }}>
        <Link to="/notifications" className="card" style={{ color: 'inherit' }}>🔔 Notifications</Link>
        {isAdmin && (
          <Link to="/admin" className="card" style={{ color: 'inherit' }}>🛠 Admin panel</Link>
        )}
      </div>
    </div>
  );
}
