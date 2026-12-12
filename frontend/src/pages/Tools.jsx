import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client.js';
import Loading from '../components/Loading.jsx';
import StateMessage from '../components/StateMessage.jsx';

const CATEGORY_LABELS = {
  website: 'Website checks',
  code: 'Coding helpers',
  security: 'Security & keys',
  fix: 'Troubleshooting',
  hosting: 'Hosting',
  create: 'Creating',
};

export default function Tools() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').toLowerCase();
  const [tools, setTools] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api
      .get('/api/tools')
      .then((d) => setTools(d.tools))
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <StateMessage title="Couldn't load tools" message={error} />;
  if (!tools) return <Loading rows={4} />;

  const shown = tools.filter(
    (t) => !q || t.name.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q)
  );
  const groups = {};
  for (const t of shown) (groups[t.category] ||= []).push(t);

  return (
    <div>
      <h1 className="page-title">Explore Tools</h1>
      <input
        placeholder="Search tools…"
        value={params.get('q') || ''}
        onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
        style={{ marginBottom: 16 }}
      />
      {shown.length === 0 && <StateMessage title="No tools found" message="Try a different search." />}
      {Object.entries(groups).map(([cat, list]) => (
        <div key={cat} style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 15, margin: '0 0 12px', opacity: 0.7 }}>
            {CATEGORY_LABELS[cat] || cat}
          </h2>
          <div className="card-grid">
            {list.map((t) => (
              <Link
                key={t.id}
                to={`/tools/${t.id}`}
                className="card"
                style={{ textDecoration: 'none', color: 'inherit' }}
              >
                <div style={{ fontSize: 22, marginBottom: 8 }}>{t.icon}</div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{t.name}</div>
                <div style={{ fontSize: 12, opacity: 0.6, marginTop: 4 }}>{t.desc}</div>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
