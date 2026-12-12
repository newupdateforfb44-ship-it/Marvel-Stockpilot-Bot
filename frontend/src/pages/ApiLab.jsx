import { useState } from 'react';
import { api } from '../api/client.js';
import { haptic } from '../telegram/telegram.js';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'];

function parseHeaders(text) {
  const out = {};
  for (const line of text.split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

export default function ApiLab() {
  const [method, setMethod] = useState('GET');
  const [url, setUrl] = useState('');
  const [headers, setHeaders] = useState('');
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const send = async () => {
    haptic('light');
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const r = await api.post('/api/apilab/send', {
        method,
        url: url.trim(),
        headers: parseHeaders(headers),
        body: body || undefined,
      });
      setResult(r.result);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  let prettyBody = result?.body || '';
  try {
    prettyBody = JSON.stringify(JSON.parse(prettyBody), null, 2);
  } catch {
    /* not JSON — show as is */
  }

  return (
    <div>
      <h1 className="page-title">API Lab</h1>
      <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 8, marginBottom: 8 }}>
        <select value={method} onChange={(e) => setMethod(e.target.value)}>
          {METHODS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <input placeholder="https://api.example.com/path" value={url} onChange={(e) => setUrl(e.target.value)} />
      </div>
      <textarea
        placeholder={'Headers (one per line)\nAuthorization: Bearer …'}
        value={headers}
        onChange={(e) => setHeaders(e.target.value)}
        rows={3}
        style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, marginBottom: 8 }}
      />
      {!['GET', 'HEAD'].includes(method) && (
        <textarea
          placeholder="Request body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={5}
          style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, marginBottom: 8 }}
        />
      )}
      <button className="btn" onClick={send} disabled={!url.trim() || loading}>
        {loading ? 'Sending…' : 'Send'}
      </button>
      {error && <div style={{ color: '#f85149', marginTop: 12 }}>{error}</div>}
      {result && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 600, marginBottom: 8, color: result.status < 400 ? '#3fb950' : '#f85149' }}>
            {result.status} {result.statusText}{' '}
            <span style={{ opacity: 0.6, fontWeight: 400 }}>· {result.responseTimeMs} ms</span>
          </div>
          <details style={{ marginBottom: 8 }}>
            <summary style={{ cursor: 'pointer', fontSize: 13 }}>Response headers</summary>
            <pre className="card" style={{ overflow: 'auto', fontSize: 11 }}>
              {JSON.stringify(result.headers, null, 2)}
            </pre>
          </details>
          <pre className="card" style={{ overflow: 'auto', fontSize: 12, maxHeight: '50vh' }}>
            {prettyBody || '(empty body)'}
          </pre>
          {result.truncated && (
            <div style={{ fontSize: 12, opacity: 0.6 }}>Response truncated at 200KB.</div>
          )}
        </div>
      )}
    </div>
  );
}
