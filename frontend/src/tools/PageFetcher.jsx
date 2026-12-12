// tools/PageFetcher.jsx — paste a page link, get its HTML, text and links
import { useState } from 'react';
import { api } from '../api/client.js';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

const VIEWS = [
  ['html', 'HTML'],
  ['text', 'Text'],
  ['links', 'Links'],
  ['info', 'Info'],
];

export default function PageFetcher() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(null);
  const [view, setView] = useState('html');

  const run = async () => {
    setLoading(true);
    setError(null);
    setPage(null);
    try {
      const d = await api.post('/api/weblookup/page', { url: url.trim() });
      setPage(d.result);
      setView('html');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  let content = '';
  if (page) {
    if (view === 'html') content = page.html;
    else if (view === 'text') content = page.text;
    else if (view === 'links') content = page.links.join('\n');
    else content = JSON.stringify({ finalUrl: page.finalUrl, status: page.status, statusText: page.statusText, title: page.title, contentType: page.contentType, responseTimeMs: page.responseTimeMs, truncated: page.truncated }, null, 2);
  }

  return (
    <ToolLayout title="Page HTML Fetcher" error={error} loading={loading}>
      <input placeholder="https://example.com/some/page" value={url} onChange={(e) => setUrl(e.target.value)} style={{ marginBottom: 12 }} />
      <button className="btn" onClick={run} disabled={!url.trim() || loading}>
        Fetch page
      </button>
      {page && (
        <>
          <div style={{ fontSize: 13, marginTop: 12, opacity: 0.8 }}>
            <span style={{ color: page.status < 400 ? '#3fb950' : '#f85149', fontWeight: 600 }}>{page.status}</span>{' '}
            · {page.title || '(no title)'} · {page.html.length.toLocaleString()} chars
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
            {VIEWS.map(([id, label]) => (
              <button key={id} className={view === id ? 'btn' : 'btn btn-ghost'} style={{ padding: '6px 10px', fontSize: 13 }} onClick={() => setView(id)}>
                {label}
              </button>
            ))}
          </div>
          <pre className="card" style={{ overflow: 'auto', fontSize: 12, maxHeight: '55vh', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {content || '(empty)'}
          </pre>
          <CopyButton text={content} />
          {page.truncated && <div style={{ fontSize: 12, opacity: 0.6, marginTop: 6 }}>Page truncated at 1MB.</div>}
        </>
      )}
    </ToolLayout>
  );
}
