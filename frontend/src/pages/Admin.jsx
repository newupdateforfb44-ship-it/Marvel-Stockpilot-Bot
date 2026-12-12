import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import Loading from '../components/Loading.jsx';
import StateMessage from '../components/StateMessage.jsx';

const TABS = ['overview', 'users', 'announce', 'audit'];

export default function Admin() {
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState('overview');

  if (!isAdmin) {
    return <StateMessage title="Admins only" message="You don't have access to this page." />;
  }

  return (
    <div>
      <Link to="/account" style={{ display: 'inline-block', marginBottom: 12 }}>← Account</Link>
      <h1 className="page-title">Admin</h1>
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
      {tab === 'overview' && <Overview />}
      {tab === 'users' && <Users />}
      {tab === 'announce' && <Announce />}
      {tab === 'audit' && <Audit />}
    </div>
  );
}

function useFetch(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    api.get(path).then(setData).catch((e) => setError(e.message));
  }, [path]);
  useEffect(load, [load]);
  return { data, error, reload: load };
}

function Overview() {
  const { data, error } = useFetch('/api/admin/overview');
  if (error) return <StateMessage title="Error" message={error} />;
  if (!data) return <Loading rows={2} />;
  return (
    <div className="card-grid">
      <div className="card">
        <div style={{ fontSize: 26, fontWeight: 700 }}>{data.userCount}</div>
        <div style={{ opacity: 0.6, fontSize: 13 }}>Users</div>
      </div>
      <div className="card">
        <div style={{ fontSize: 26, fontWeight: 700 }}>{data.projectCount}</div>
        <div style={{ opacity: 0.6, fontSize: 13 }}>Hosted bots</div>
      </div>
    </div>
  );
}

function Users() {
  const { data, error, reload } = useFetch('/api/admin/users?limit=100');
  const [msg, setMsg] = useState(null);
  const [query, setQuery] = useState('');

  const update = async (id, patch) => {
    setMsg(null);
    try {
      await api.post(`/api/admin/users/${id}`, patch);
      reload();
    } catch (e) {
      setMsg(e.message);
    }
  };

  if (error) return <StateMessage title="Error" message={error} />;
  if (!data) return <Loading rows={3} />;

  const q = query.trim().toLowerCase();
  const users = data.users.filter(
    (u) =>
      !q ||
      String(u.id).includes(q) ||
      (u.username || '').toLowerCase().includes(q) ||
      (u.firstName || '').toLowerCase().includes(q)
  );

  return (
    <div>
      <input placeholder="Search by name, @username or ID" value={query} onChange={(e) => setQuery(e.target.value)} style={{ marginBottom: 12 }} />
      {msg && <div style={{ color: '#f85149', marginBottom: 8 }}>{msg}</div>}
      <div style={{ display: 'grid', gap: 10 }}>
        {users.map((u) => (
          <div key={u.id} className="card" style={{ opacity: u.suspended ? 0.6 : 1 }}>
            <div style={{ fontWeight: 600 }}>
              {u.firstName} {u.lastName} {u.username && <span style={{ opacity: 0.6 }}>@{u.username}</span>}
            </div>
            <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 8 }}>
              ID {u.id}{u.suspended ? ' · suspended' : ''}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select value={u.plan} onChange={(e) => update(u.id, { plan: e.target.value })} style={{ width: 'auto' }}>
                <option value="free">Free</option>
                <option value="pro">Pro</option>
                <option value="custom">Custom</option>
              </select>
              <select value={u.role} onChange={(e) => update(u.id, { role: e.target.value })} style={{ width: 'auto' }}>
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
              <button
                className="btn btn-ghost"
                style={{ color: u.suspended ? 'inherit' : '#f85149', minHeight: 36 }}
                onClick={() => update(u.id, { suspended: !u.suspended })}
              >
                {u.suspended ? 'Unsuspend' : 'Suspend'}
              </button>
            </div>
          </div>
        ))}
        {users.length === 0 && <StateMessage title="No users found" />}
      </div>
    </div>
  );
}

function Announce() {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [userId, setUserId] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (userId.trim()) {
        await api.post(`/api/admin/notify/${userId.trim()}`, { title, body });
        setMsg({ ok: true, text: 'Notification sent to that user.' });
      } else {
        await api.post('/api/admin/announce', { title, body });
        setMsg({ ok: true, text: 'Announcement published to everyone.' });
      }
      setTitle('');
      setBody('');
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <input placeholder="Title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} style={{ marginBottom: 8 }} />
      <textarea
        placeholder="Message"
        value={body}
        rows={4}
        maxLength={2000}
        onChange={(e) => setBody(e.target.value)}
        style={{ width: '100%', marginBottom: 8 }}
      />
      <input
        placeholder="Telegram ID (leave empty to announce to everyone)"
        value={userId}
        onChange={(e) => setUserId(e.target.value.replace(/\D/g, ''))}
        inputMode="numeric"
        style={{ marginBottom: 12 }}
      />
      <button className="btn" onClick={send} disabled={busy || !title.trim() || !body.trim()}>
        {busy ? 'Sending…' : userId ? 'Send to user' : 'Announce to all'}
      </button>
      {msg && <div style={{ marginTop: 12, color: msg.ok ? '#3fb950' : '#f85149' }}>{msg.text}</div>}
    </div>
  );
}

function Audit() {
  const { data, error } = useFetch('/api/admin/audit?limit=100');
  if (error) return <StateMessage title="Error" message={error} />;
  if (!data) return <Loading rows={3} />;
  if (!data.logs.length) return <StateMessage title="Nothing yet" message="Admin actions will show up here." />;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {data.logs.map((l, i) => (
        <div key={i} className="card" style={{ fontSize: 13 }}>
          <div style={{ fontWeight: 600 }}>{l.action}</div>
          <div style={{ opacity: 0.6, fontSize: 12 }}>
            by {l.actorId} · {new Date(l.ts).toLocaleString()}
          </div>
          <pre style={{ margin: '6px 0 0', fontSize: 11, whiteSpace: 'pre-wrap' }}>{JSON.stringify(l.meta)}</pre>
        </div>
      ))}
    </div>
  );
}
