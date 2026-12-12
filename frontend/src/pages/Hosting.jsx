import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { haptic } from '../telegram/telegram.js';
import Loading from '../components/Loading.jsx';
import StateMessage from '../components/StateMessage.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

export default function Hosting() {
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', runtime: 'node', template: '' });
  const [templates, setTemplates] = useState([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState(null);

  const load = () =>
    api
      .get('/api/hosting/projects')
      .then((d) => setProjects(d.projects))
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
    api.get('/api/hosting/templates').then((d) => setTemplates(d.templates)).catch(() => {});
  }, []);

  const create = async () => {
    setSaving(true);
    setFormError(null);
    try {
      await api.post('/api/hosting/projects', form);
      haptic('success');
      setCreating(false);
      setForm({ name: '', runtime: 'node', template: '' });
      await load();
    } catch (e) {
      setFormError(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (error) return <StateMessage title="Couldn't load your bots" message={error} />;
  if (!projects) return <Loading rows={3} />;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h1 className="page-title" style={{ margin: 0 }}>Bot Hosting</h1>
        <button className="btn" onClick={() => setCreating((v) => !v)}>
          {creating ? 'Cancel' : '＋ New bot'}
        </button>
      </div>

      {creating && (
        <div className="card" style={{ marginBottom: 16 }}>
          <input
            placeholder="Bot name"
            value={form.name}
            maxLength={60}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            style={{ marginBottom: 8 }}
          />
          <select
            value={form.template}
            onChange={(e) => setForm({ ...form, template: e.target.value })}
            style={{ marginBottom: 8 }}
          >
            <option value="">Empty project (upload my own ZIP)</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>Starter: {t.name}</option>
            ))}
          </select>
          {!form.template && (
            <select
              value={form.runtime}
              onChange={(e) => setForm({ ...form, runtime: e.target.value })}
              style={{ marginBottom: 12 }}
            >
              <option value="node">Node.js</option>
              <option value="python">Python</option>
            </select>
          )}
          {form.template && (
            <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 12 }}>
              Add your BOT_TOKEN in the bot's Env tab, then press Start.
            </div>
          )}
          <button className="btn" onClick={create} disabled={saving || !form.name.trim()}>
            {saving ? 'Creating…' : 'Create bot'}
          </button>
          {formError && <div style={{ color: '#f85149', marginTop: 10 }}>{formError}</div>}
        </div>
      )}

      {projects.length === 0 ? (
        <StateMessage
          title="No bots yet"
          message="Tap “New bot”, then upload your bot's ZIP and press Start."
        />
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {projects.map((p) => (
            <Link
              key={p.id}
              to={`/hosting/${p.id}`}
              className="card"
              style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}
            >
              <div style={{ fontWeight: 600, marginBottom: 4 }}>{p.name}</div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 12 }}>
                <StatusBadge status={p.status} />
                <span style={{ opacity: 0.6 }}>{p.runtime}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
