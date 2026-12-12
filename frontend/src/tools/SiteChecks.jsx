import { useState } from 'react';
import { api } from '../api/client.js';
import ToolLayout from './ToolLayout.jsx';

function Field({ value, onChange, placeholder }) {
  return <input placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} style={{ marginBottom: 12 }} />;
}

export function RedirectTracer() {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [r, setR] = useState(null);
  const run = async () => {
    setBusy(true); setErr(null); setR(null);
    try { setR((await api.post('/api/weblookup/redirects', { url: url.trim() })).result); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <ToolLayout title="Redirect Tracer" error={err} loading={busy}>
      <Field placeholder="https://example.com" value={url} onChange={setUrl} />
      <button className="btn" onClick={run} disabled={!url.trim() || busy}>Trace</button>
      {r && (
        <div style={{ marginTop: 12 }}>
          {r.hops.map((h, i) => (
            <div key={i} className="card" style={{ marginBottom: 6, fontSize: 12, wordBreak: 'break-all' }}>
              <b style={{ color: h.status < 300 ? '#3fb950' : h.status < 400 ? '#d29922' : '#f85149' }}>{h.status}</b> · {h.ms} ms
              <div style={{ opacity: 0.7 }}>{h.url}</div>
            </div>
          ))}
          <div style={{ fontSize: 13, marginTop: 8 }}>
            {r.hops.length - 1} redirect{r.hops.length - 1 === 1 ? '' : 's'} · final status {r.finalStatus}
            {!r.httpsOnly && <div style={{ color: '#d29922' }}>Some hops are plain HTTP. Serve everything over HTTPS.</div>}
            {r.tooMany && <div style={{ color: '#f85149' }}>Redirect loop or too many hops.</div>}
          </div>
        </div>
      )}
    </ToolLayout>
  );
}

export function SecurityHeaders() {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [r, setR] = useState(null);
  const run = async () => {
    setBusy(true); setErr(null); setR(null);
    try { setR((await api.post('/api/weblookup/security-headers', { url: url.trim() })).result); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <ToolLayout title="Security Headers" error={err} loading={busy}>
      <Field placeholder="https://yoursite.com" value={url} onChange={setUrl} />
      <button className="btn" onClick={run} disabled={!url.trim() || busy}>Audit</button>
      {r && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>Score {r.score}</div>
          {r.checks.map((c) => (
            <div key={c.label} className="card" style={{ marginBottom: 6, fontSize: 13 }}>
              <span style={{ color: c.present ? '#3fb950' : '#f85149', fontWeight: 600 }}>{c.present ? '✓' : '✗'}</span> {c.label}
              {!c.present && <div style={{ opacity: 0.7, marginTop: 4 }}>{c.advice}</div>}
            </div>
          ))}
          {r.leaks.length > 0 && (
            <div className="card" style={{ fontSize: 13, color: '#d29922' }}>
              {r.leaks.map((l) => <div key={l} style={{ fontFamily: 'monospace' }}>{l}</div>)}
              <div style={{ marginTop: 4 }}>{r.leakAdvice}</div>
            </div>
          )}
        </div>
      )}
    </ToolLayout>
  );
}

export function SslCheck() {
  const [host, setHost] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [r, setR] = useState(null);
  const run = async () => {
    setBusy(true); setErr(null); setR(null);
    try { setR((await api.post('/api/weblookup/ssl', { host: host.trim() })).result); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <ToolLayout title="SSL Certificate" error={err} loading={busy}>
      <Field placeholder="example.com" value={host} onChange={setHost} />
      <button className="btn" onClick={run} disabled={!host.trim() || busy}>Check certificate</button>
      {r && (
        <div className="card" style={{ marginTop: 12, fontSize: 13, lineHeight: 1.7 }}>
          <div>Status: <b style={{ color: r.expired || !r.trusted ? '#f85149' : '#3fb950' }}>{r.expired ? 'expired' : r.trusted ? 'valid and trusted' : 'NOT trusted'}</b></div>
          {!r.trusted && r.trustError && <div style={{ color: '#f85149' }}>{r.trustError}</div>}
          <div>Expires: {new Date(r.validTo).toLocaleDateString()} ({r.daysLeft} days left)</div>
          <div>Issued by: {r.issuer || 'unknown'}</div>
          <div>Name on cert: {r.subject || 'unknown'}</div>
          <div>Protocol: {r.protocol}</div>
          {r.daysLeft <= 21 && r.daysLeft >= 0 && <div style={{ color: '#d29922' }}>Renew soon. Many providers renew automatically, so check that auto-renew is on.</div>}
        </div>
      )}
    </ToolLayout>
  );
}

export function SeoCheck() {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [r, setR] = useState(null);
  const run = async () => {
    setBusy(true); setErr(null); setR(null);
    try { setR((await api.post('/api/weblookup/seo', { url: url.trim() })).result); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <ToolLayout title="SEO Check" error={err} loading={busy}>
      <Field placeholder="https://yoursite.com/page" value={url} onChange={setUrl} />
      <button className="btn" onClick={run} disabled={!url.trim() || busy}>Check page</button>
      {r && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>Score {r.score}</div>
          {r.checks.map((c) => (
            <div key={c.label} className="card" style={{ marginBottom: 6, fontSize: 13 }}>
              <span style={{ color: c.ok ? '#3fb950' : '#d29922', fontWeight: 600 }}>{c.ok ? '✓' : '!'}</span> {c.label}
              <span style={{ opacity: 0.6 }}> · {c.value}</span>
              {!c.ok && <div style={{ opacity: 0.7, marginTop: 4 }}>{c.advice}</div>}
            </div>
          ))}
        </div>
      )}
    </ToolLayout>
  );
}

export function SitemapCheck() {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [r, setR] = useState(null);
  const run = async () => {
    setBusy(true); setErr(null); setR(null);
    try { setR((await api.post('/api/weblookup/sitemap', { url: url.trim() })).result); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <ToolLayout title="Sitemap Checker" error={err} loading={busy}>
      <Field placeholder="https://yoursite.com" value={url} onChange={setUrl} />
      <button className="btn" onClick={run} disabled={!url.trim() || busy}>Check sitemap</button>
      {r && !r.found && <div className="card" style={{ marginTop: 12, color: '#f85149' }}>{r.message}</div>}
      {r && r.found && (
        <div className="card" style={{ marginTop: 12, fontSize: 13 }}>
          <div>{r.urlCount} URLs listed · checked the first {r.checkedCount}</div>
          {r.message && <div style={{ opacity: 0.7, marginTop: 4 }}>{r.message}</div>}
          {r.broken.length === 0 ? (
            <div style={{ color: '#3fb950', marginTop: 6 }}>No broken links in the sample.</div>
          ) : (
            <div style={{ marginTop: 6 }}>
              <div style={{ color: '#f85149' }}>{r.broken.length} broken in the sample:</div>
              {r.broken.map((b) => <div key={b.url} style={{ fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all' }}>{b.status || 'error'} {b.url}</div>)}
            </div>
          )}
        </div>
      )}
    </ToolLayout>
  );
}

export function DnsPropagation() {
  const [host, setHost] = useState('');
  const [type, setType] = useState('A');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [r, setR] = useState(null);
  const run = async () => {
    setBusy(true); setErr(null); setR(null);
    try { setR((await api.post('/api/weblookup/dns-propagation', { host: host.trim(), type })).result); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <ToolLayout title="DNS Propagation" error={err} loading={busy}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px', gap: 8, marginBottom: 12 }}>
        <input placeholder="example.com" value={host} onChange={(e) => setHost(e.target.value)} />
        <select value={type} onChange={(e) => setType(e.target.value)}>
          {['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME'].map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>
      <button className="btn" onClick={run} disabled={!host.trim() || busy}>Compare resolvers</button>
      {r && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontWeight: 600, color: r.agree ? '#3fb950' : '#d29922', marginBottom: 8 }}>
            {r.agree ? 'All resolvers agree' : 'Resolvers disagree. The change may still be spreading.'}
          </div>
          {r.results.map((x) => (
            <div key={x.resolver} className="card" style={{ marginBottom: 6, fontSize: 12, wordBreak: 'break-all' }}>
              <b>{x.resolver}</b> <span style={{ opacity: 0.6 }}>({x.ip})</span>
              <div style={{ fontFamily: 'monospace', marginTop: 4 }}>{x.values.length ? x.values.join('\n') : x.error || 'no record'}</div>
            </div>
          ))}
        </div>
      )}
    </ToolLayout>
  );
}
