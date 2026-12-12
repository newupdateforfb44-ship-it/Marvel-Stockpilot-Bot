import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import Loading from '../components/Loading.jsx';
import StateMessage from '../components/StateMessage.jsx';

export default function Notifications() {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = () => {
    api
      .get('/api/notifications')
      .then((d) => setNotes(d.notifications))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const markRead = async (id) => {
    try {
      await api.post(`/api/notifications/${id}/read`);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  if (loading) return <Loading rows={4} />;
  if (error) return <StateMessage title="Error" message={error} />;

  return (
    <div>
      <h1 className="page-title">Notifications</h1>
      {notes.length === 0 ? (
        <StateMessage title="All clear" message="No notifications yet." />
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {notes.map((n) => (
            <div
              key={n.id}
              className="card"
              style={{ opacity: n.read ? 0.55 : 1, cursor: 'pointer' }}
              onClick={() => !n.read && markRead(n.id)}
            >
              <div style={{ fontWeight: 600, marginBottom: 4 }}>{n.title}</div>
              <div style={{ fontSize: 13 }}>{n.body}</div>
              <div style={{ fontSize: 11, opacity: 0.5, marginTop: 6 }}>
                {new Date(n.ts).toLocaleString()}
                {n.read ? ' · read' : ' · unread'}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
