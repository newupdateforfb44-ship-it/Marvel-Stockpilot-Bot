// pages/ApiConsole.jsx — store an API's docs + key once, then build and send requests
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { haptic } from '../telegram/telegram.js';
import Loading from '../components/Loading.jsx';
import StateMessage from '../components/StateMessage.jsx';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'];
const AUTH_OPTIONS = [
  { v: 'bearer', l: 'Bearer token (Authorization header)' },
  { v: 'header', l: 'Custom header (e.g. X-API-Key)' },
  { v: 'query', l: 'Query parameter (e.g. api_key)' },
  { v: 'none', l: 'No auth' },
];

// "name=value" lines → object (used for path values and query params)
function parseKV(text, sep = '=') {
  const out = {};
  for (const line of text.split('\n')) {
    const i = line.indexOf(sep);
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}
const toLines = (obj, sep = '=') => Object.entries(obj || {}).map(([k, v]) => `${k}${sep}${v}`).join('\n');
const pathNames = (path) => [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);

function errText(e) {
  return e?.message || 'Something went wrong';
}

const box = { width: '100%', fontFamily: 'monospace', fontSize: 12, marginBottom: 8 };

export default function ApiConsole() {
  const [profiles, setProfiles] = useState(null);
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api.get('/api/apiconsole/profiles');
      setProfiles(d.profiles);
      setError(null);
    } catch (e) {
      setError(errText(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error && !profiles) return <StateMessage title="Couldn't load" message={error} />;
  if (!profiles) return <Loading rows={3} />;

  const selected = profiles.find((p) => p.id === selectedId);
  if (selected) {
    return <ProfileView key={selected.id} profile={selected} onChanged={load} onBack={() => setSelectedId(null)} />;
  }

  return (
    <div>
      <h1 className="page-title">API Console</h1>
      <p style={{ fontSize: 13, opacity: 0.7, marginTop: -8 }}>
        Save an API's docs and key once, then send requests without retyping them.
      </p>
      {profiles.length === 0 && !creating && (
        <StateMessage title="No APIs yet" message="Add one below, then paste its docs." />
      )}
      {profiles.map((p) => (
        <button
          key={p.id}
          className="card"
          style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 8, cursor: 'pointer', color: 'inherit' }}
          onClick={() => {
            haptic('light');
            setSelectedId(p.id);
          }}
        >
          <div style={{ fontWeight: 600 }}>{p.name}</div>
          <div style={{ fontSize: 12, opacity: 0.6, marginTop: 4 }}>
            {p.baseUrl || 'No base URL yet'} · {p.endpoints?.length || 0} endpoints · key {p.hasKey ? p.keyHint || 'saved' : 'none'}
          </div>
        </button>
      ))}
      {creating ? (
        <NewProfile
          onCancel={() => setCreating(false)}
          onCreated={async (profile) => {
            setCreating(false);
            await load();
            setSelectedId(profile.id);
          }}
        />
      ) : (
        <button className="btn" onClick={() => setCreating(true)} style={{ marginTop: 8 }}>
          + New API profile
        </button>
      )}
      <div style={{ marginTop: 20, fontSize: 13 }}>
        Need a one-off request? <Link to="/apilab">Open the raw request sender</Link>
      </div>
    </div>
  );
}

function NewProfile({ onCreated, onCancel }) {
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [authType, setAuthType] = useState('bearer');
  const [authName, setAuthName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const d = await api.post('/api/apiconsole/profiles', { name, baseUrl, authType, authName, apiKey });
      haptic('success');
      onCreated(d.profile);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div style={{ fontWeight: 600, marginBottom: 10 }}>New API profile</div>
      <input placeholder="Name (e.g. My shop API)" value={name} onChange={(e) => setName(e.target.value)} style={{ marginBottom: 8 }} />
      <input placeholder="Base URL (https://api.example.com)" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} style={{ marginBottom: 8 }} />
      <select value={authType} onChange={(e) => setAuthType(e.target.value)} style={{ marginBottom: 8, width: '100%' }}>
        {AUTH_OPTIONS.map((o) => (
          <option key={o.v} value={o.v}>{o.l}</option>
        ))}
      </select>
      {(authType === 'header' || authType === 'query') && (
        <input
          placeholder={authType === 'header' ? 'Header name, e.g. X-API-Key' : 'Parameter name, e.g. api_key'}
          value={authName}
          onChange={(e) => setAuthName(e.target.value)}
          style={{ marginBottom: 8 }}
        />
      )}
      {authType !== 'none' && (
        <input type="password" placeholder="API key (stored encrypted)" value={apiKey} onChange={(e) => setApiKey(e.target.value)} style={{ marginBottom: 8 }} />
      )}
      {err && <div style={{ color: '#f85149', fontSize: 13, marginBottom: 8 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn" onClick={save} disabled={busy || !name.trim()}>
          {busy ? 'Saving…' : 'Create'}
        </button>
        <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

const TABS = [
  ['request', 'Request'],
  ['docs', 'Docs'],
  ['shop', 'Shop'],
  ['saved', 'Saved'],
  ['history', 'History'],
  ['settings', 'Settings'],
];

function ProfileView({ profile, onChanged, onBack }) {
  const [tab, setTab] = useState('request');
  const [draft, setDraft] = useState(null); // request loaded from Docs or Saved

  const openDraft = (d) => {
    setDraft({ ...d, _k: Date.now() });
    setTab('request');
  };

  return (
    <div>
      <button className="btn btn-ghost" onClick={onBack} style={{ marginBottom: 8 }}>← All APIs</button>
      <h1 className="page-title" style={{ marginBottom: 4 }}>{profile.name}</h1>
      <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 12 }}>
        {profile.baseUrl || 'No base URL'} · key {profile.hasKey ? profile.keyHint || 'saved' : 'none'}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {TABS.map(([id, label]) => (
          <button
            key={id}
            className={tab === id ? 'btn' : 'btn btn-ghost'}
            style={{ padding: '6px 10px', fontSize: 13 }}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'request' && <RequestBuilder profile={profile} draft={draft} />}
      {tab === 'docs' && (
        <DocsTab
          profile={profile}
          onChanged={onChanged}
          onUse={(ep) =>
            openDraft({
              method: ep.method,
              path: ep.path,
              pathParams: Object.fromEntries(pathNames(ep.path).map((n) => [n, ''])),
              query: Object.fromEntries(ep.params.filter((p) => p.in === 'query').map((p) => [p.name, ''])),
              headers: {},
              body: ep.hasBody ? '{\n  \n}' : '',
            })
          }
        />
      )}
      {tab === 'shop' && <ShopTab profile={profile} onChanged={onChanged} />}
      {tab === 'saved' && <SavedTab profile={profile} onOpen={openDraft} />}
      {tab === 'history' && <HistoryTab profile={profile} />}
      {tab === 'settings' && <SettingsTab profile={profile} onChanged={onChanged} onDeleted={onBack} />}
    </div>
  );
}

function RequestBuilder({ profile, draft }) {
  const [method, setMethod] = useState('GET');
  const [path, setPath] = useState('/');
  const [pathText, setPathText] = useState('');
  const [queryText, setQueryText] = useState('');
  const [headerText, setHeaderText] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [result, setResult] = useState(null);
  const [saveMsg, setSaveMsg] = useState(null);

  // Load a draft (from Docs or Saved). Each draft is a new object, so re-opening refreshes it.
  useEffect(() => {
    if (!draft) return;
    setMethod(draft.method || 'GET');
    setPath(draft.path || '/');
    setPathText(toLines(draft.pathParams || {}));
    setQueryText(toLines(draft.query || {}));
    setHeaderText(toLines(draft.headers || {}, ': '));
    setBody(draft.body || '');
    setResult(null);
    setErr(null);
  }, [draft]);

  const pickEndpoint = (idx) => {
    if (idx === '') return;
    const ep = profile.endpoints[Number(idx)];
    if (!ep) return;
    setMethod(ep.method);
    setPath(ep.path);
    setPathText(toLines(Object.fromEntries(pathNames(ep.path).map((n) => [n, '']))));
    setQueryText(toLines(Object.fromEntries(ep.params.filter((p) => p.in === 'query').map((p) => [p.name, '']))));
    setBody(ep.hasBody ? '{\n  \n}' : '');
    setResult(null);
  };

  const requestPayload = () => ({
    method,
    path,
    pathParams: parseKV(pathText),
    query: parseKV(queryText),
    headers: parseKV(headerText, ':'),
    body: ['GET', 'HEAD'].includes(method) ? undefined : body || undefined,
  });

  const send = async () => {
    haptic('light');
    setBusy(true);
    setErr(null);
    setResult(null);
    setSaveMsg(null);
    try {
      const d = await api.post(`/api/apiconsole/profiles/${profile.id}/send`, requestPayload());
      setResult(d.result);
      haptic('success');
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    try {
      await api.post(`/api/apiconsole/profiles/${profile.id}/requests`, { ...requestPayload(), name: `${method} ${path}` });
      setSaveMsg('Saved to Saved tab');
    } catch (e) {
      setSaveMsg(errText(e));
    }
  };

  let pretty = result?.body || '';
  try {
    pretty = JSON.stringify(JSON.parse(pretty), null, 2);
  } catch {
    /* not JSON */
  }

  return (
    <div>
      {profile.endpoints?.length > 0 && (
        <select onChange={(e) => pickEndpoint(e.target.value)} defaultValue="" style={{ width: '100%', marginBottom: 8 }}>
          <option value="">Pick an endpoint from the docs…</option>
          {profile.endpoints.map((ep, i) => (
            <option key={i} value={i}>
              {ep.method} {ep.path}{ep.summary ? ` — ${ep.summary}` : ''}
            </option>
          ))}
        </select>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 8, marginBottom: 8 }}>
        <select value={method} onChange={(e) => setMethod(e.target.value)}>
          {METHODS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <input placeholder="/orders/{id}" value={path} onChange={(e) => setPath(e.target.value)} />
      </div>
      <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 4 }}>Path values — one per line (name=value)</div>
      <textarea rows={2} value={pathText} onChange={(e) => setPathText(e.target.value)} placeholder="id=123" style={box} />
      <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 4 }}>Query — one per line (name=value)</div>
      <textarea rows={2} value={queryText} onChange={(e) => setQueryText(e.target.value)} placeholder="page=1" style={box} />
      <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 4 }}>Extra headers — one per line (Name: value)</div>
      <textarea rows={2} value={headerText} onChange={(e) => setHeaderText(e.target.value)} placeholder="Accept: application/json" style={box} />
      {!['GET', 'HEAD'].includes(method) && (
        <>
          <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 4 }}>Body (JSON or text)</div>
          <textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} style={box} />
        </>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={send} disabled={busy || !path.trim()}>
          {busy ? 'Sending…' : 'Send'}
        </button>
        <button className="btn btn-ghost" onClick={save} disabled={!path.trim()}>Save request</button>
      </div>
      {saveMsg && <div style={{ fontSize: 12, opacity: 0.7, marginTop: 6 }}>{saveMsg}</div>}
      {err && <div style={{ color: '#f85149', marginTop: 12 }}>{err}</div>}
      {result && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 600, marginBottom: 4, color: result.status < 400 ? '#3fb950' : '#f85149' }}>
            {result.status} {result.statusText}{' '}
            <span style={{ opacity: 0.6, fontWeight: 400 }}>· {result.responseTimeMs} ms</span>
          </div>
          <div style={{ fontSize: 11, opacity: 0.6, wordBreak: 'break-all', marginBottom: 8 }}>{result.requestUrl}</div>
          <details style={{ marginBottom: 8 }}>
            <summary style={{ cursor: 'pointer', fontSize: 13 }}>Response headers</summary>
            <pre className="card" style={{ overflow: 'auto', fontSize: 11 }}>{JSON.stringify(result.headers, null, 2)}</pre>
          </details>
          <pre className="card" style={{ overflow: 'auto', fontSize: 12, maxHeight: '50vh' }}>{pretty || '(empty body)'}</pre>
          {result.truncated && <div style={{ fontSize: 12, opacity: 0.6 }}>Response truncated at 200KB.</div>}
        </div>
      )}
    </div>
  );
}

function DocsTab({ profile, onChanged, onUse }) {
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);
  const [stored, setStored] = useState(null);

  const doImport = async () => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const d = await api.post(`/api/apiconsole/profiles/${profile.id}/docs`, url.trim() ? { url: url.trim() } : { text });
      setMsg(d.note);
      setText('');
      await onChanged();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const viewStored = async () => {
    try {
      const d = await api.get(`/api/apiconsole/profiles/${profile.id}/docs`);
      setStored(d.docs || '(no docs stored)');
    } catch (e) {
      setErr(errText(e));
    }
  };

  return (
    <div>
      <div className="card" style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>
          {profile.endpoints?.length ? `${profile.endpoints.length} endpoints` : 'No endpoints yet'}
        </div>
        <div style={{ fontSize: 12, opacity: 0.6 }}>
          {profile.docsSource ? `Source: ${profile.docsSource}` : 'Paste an OpenAPI/Swagger JSON spec, or any text docs to keep as reference.'}
        </div>
      </div>

      {profile.endpoints?.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          {profile.endpoints.map((ep, i) => (
            <button
              key={i}
              className="card"
              onClick={() => onUse(ep)}
              style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 6, cursor: 'pointer', color: 'inherit' }}
            >
              <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{ep.method}</span>{' '}
              <span style={{ fontFamily: 'monospace', fontSize: 13 }}>{ep.path}</span>
              {ep.summary && <div style={{ fontSize: 12, opacity: 0.6, marginTop: 2 }}>{ep.summary}</div>}
            </button>
          ))}
        </div>
      )}

      <div className="card">
        <div style={{ fontWeight: 600, marginBottom: 8 }}>Import docs</div>
        <input placeholder="Docs URL (OpenAPI JSON), optional" value={url} onChange={(e) => setUrl(e.target.value)} style={{ marginBottom: 8 }} />
        <textarea
          rows={6}
          placeholder="…or paste the docs here"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={!!url.trim()}
          style={box}
        />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={doImport} disabled={busy || (!url.trim() && !text.trim())}>
            {busy ? 'Importing…' : 'Import'}
          </button>
          <button className="btn btn-ghost" onClick={viewStored}>View stored docs</button>
        </div>
        {msg && <div style={{ fontSize: 13, opacity: 0.8, marginTop: 8 }}>{msg}</div>}
        {err && <div style={{ color: '#f85149', fontSize: 13, marginTop: 8 }}>{err}</div>}
        {stored !== null && <pre className="card" style={{ overflow: 'auto', fontSize: 11, maxHeight: '40vh', marginTop: 8 }}>{stored}</pre>}
      </div>
    </div>
  );
}

function SavedTab({ profile, onOpen }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState(null);

  const load = useCallback(async () => {
    try {
      const d = await api.get(`/api/apiconsole/profiles/${profile.id}/requests`);
      setList(d.requests);
    } catch (e) {
      setErr(errText(e));
    }
  }, [profile.id]);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async (id) => {
    try {
      await api.del(`/api/apiconsole/profiles/${profile.id}/requests/${id}`);
      await load();
    } catch (e) {
      setErr(errText(e));
    }
  };

  if (err) return <StateMessage title="Couldn't load" message={err} />;
  if (!list) return <Loading rows={2} />;
  if (!list.length) return <StateMessage title="Nothing saved" message="Build a request and tap Save request." />;

  return list.map((r) => (
    <div key={r.id} className="card" style={{ marginBottom: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
      <button onClick={() => onOpen(r)} style={{ flex: 1, textAlign: 'left', background: 'none', border: 0, color: 'inherit', cursor: 'pointer', padding: 0 }}>
        <div style={{ fontWeight: 600 }}>{r.name}</div>
        <div style={{ fontSize: 12, opacity: 0.6, fontFamily: 'monospace' }}>{r.method} {r.path}</div>
      </button>
      <button className="btn btn-ghost" onClick={() => remove(r.id)}>Delete</button>
    </div>
  ));
}

function HistoryTab({ profile }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    api
      .get('/api/apiconsole/history')
      .then((d) => setList(d.history.filter((h) => h.profile === profile.name)))
      .catch((e) => setErr(errText(e)));
  }, [profile.name]);

  if (err) return <StateMessage title="Couldn't load" message={err} />;
  if (!list) return <Loading rows={2} />;
  if (!list.length) return <StateMessage title="No history yet" message="Sent requests show up here (last 30 across all APIs)." />;

  return list.map((h, i) => (
    <div key={i} className="card" style={{ marginBottom: 6, fontSize: 12 }}>
      <span style={{ color: h.status < 400 ? '#3fb950' : '#f85149', fontWeight: 600 }}>{h.status}</span>{' '}
      <span style={{ fontFamily: 'monospace' }}>{h.method}</span> · {h.ms} ms · {new Date(h.ts).toLocaleString()}
      <div style={{ opacity: 0.6, wordBreak: 'break-all', marginTop: 2 }}>{h.url}</div>
    </div>
  ));
}

function SettingsTab({ profile, onChanged, onDeleted }) {
  const [name, setName] = useState(profile.name);
  const [baseUrl, setBaseUrl] = useState(profile.baseUrl || '');
  const [authType, setAuthType] = useState(profile.authType || 'bearer');
  const [authName, setAuthName] = useState(profile.authName || '');
  const [apiKey, setApiKey] = useState('');
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  const run = async (fn, okMsg) => {
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(okMsg);
      setApiKey('');
      await onChanged();
    } catch (e) {
      setErr(errText(e));
    }
  };

  return (
    <div className="card">
      <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} style={{ marginBottom: 8 }} />
      <input placeholder="Base URL" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} style={{ marginBottom: 8 }} />
      <select value={authType} onChange={(e) => setAuthType(e.target.value)} style={{ marginBottom: 8, width: '100%' }}>
        {AUTH_OPTIONS.map((o) => (
          <option key={o.v} value={o.v}>{o.l}</option>
        ))}
      </select>
      {(authType === 'header' || authType === 'query') && (
        <input placeholder="Header or parameter name" value={authName} onChange={(e) => setAuthName(e.target.value)} style={{ marginBottom: 8 }} />
      )}
      <input
        type="password"
        placeholder={profile.hasKey ? 'New API key (leave blank to keep current)' : 'API key (stored encrypted)'}
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
        style={{ marginBottom: 8 }}
      />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <button
          className="btn"
          onClick={() =>
            run(
              () => api.patch(`/api/apiconsole/profiles/${profile.id}`, { name, baseUrl, authType, authName, apiKey: apiKey || undefined }),
              'Saved'
            )
          }
        >
          Save
        </button>
        {profile.hasKey && (
          <button className="btn btn-ghost" onClick={() => run(() => api.patch(`/api/apiconsole/profiles/${profile.id}`, { clearKey: true }), 'Key removed')}>
            Remove key
          </button>
        )}
      </div>
      {msg && <div style={{ fontSize: 13, opacity: 0.8 }}>{msg}</div>}
      {err && <div style={{ color: '#f85149', fontSize: 13 }}>{err}</div>}
      <hr style={{ margin: '16px 0', opacity: 0.2 }} />
      <button
        className="btn btn-ghost"
        onClick={async () => {
          if (!window.confirm(`Delete "${profile.name}", its docs and saved requests?`)) return;
          try {
            await api.del(`/api/apiconsole/profiles/${profile.id}`);
            await onChanged();
            onDeleted();
          } catch (e) {
            setErr(errText(e));
          }
        }}
      >
        Delete this API profile
      </button>
    </div>
  );
}

const SHOP_DEFAULTS = {
  listPath: '/products',
  itemsPath: '',
  idField: 'id',
  nameField: 'name',
  priceField: 'price',
  stockField: '',
  currencyField: '',
  buyMethod: 'POST',
  buyPath: '/orders',
  buyBody: '{\n  "product_id": "{{id}}",\n  "quantity": "{{qty}}"\n}',
  balancePath: '',
  balanceField: 'balance',
};

function ShopTab({ profile, onChanged }) {
  const [editing, setEditing] = useState(!profile.shop);
  const [products, setProducts] = useState(null);
  const [balance, setBalance] = useState(null);
  const [currency, setCurrency] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);
  const [picked, setPicked] = useState(null);
  const [qty, setQty] = useState(1);
  const [buying, setBuying] = useState(false);
  const [order, setOrder] = useState(null);

  // fetch the list; keeps any purchase result on screen
  const fetchList = async () => {
    setLoading(true);
    setErr(null);
    try {
      const d = await api.post(`/api/apiconsole/profiles/${profile.id}/shop/products`, {});
      setProducts(d.products);
      setBalance(d.balance);
      setCurrency(d.currency);
      setPicked(null);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setLoading(false);
    }
  };

  const loadProducts = () => {
    setOrder(null);
    return fetchList();
  };

  const buy = async () => {
    haptic('light');
    setBuying(true);
    setErr(null);
    setOrder(null);
    try {
      const d = await api.post(`/api/apiconsole/profiles/${profile.id}/shop/buy`, { productId: picked.id, quantity: qty });
      setOrder(d.order);
      haptic(d.order.status === 'purchased' ? 'success' : 'error');
      if (d.order.status === 'purchased') {
        // refresh balance and stock after a successful purchase (keeps the result visible)
        fetchList();
      }
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBuying(false);
    }
  };

  if (editing) {
    return <ShopSetup profile={profile} onSaved={async () => { setEditing(false); await onChanged(); }} onCancel={profile.shop ? () => setEditing(false) : null} />;
  }

  const total = picked ? (picked.price || 0) * qty : 0;

  return (
    <div>
      <div className="card" style={{ marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div>
          <div style={{ fontSize: 12, opacity: 0.6 }}>Balance</div>
          <div style={{ fontWeight: 600 }}>{balance != null ? `${balance.toFixed(2)} ${currency}` : 'Load products to see'}</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn" onClick={loadProducts} disabled={loading}>{loading ? 'Loading…' : products ? 'Refresh' : 'Load products'}</button>
          <button className="btn btn-ghost" onClick={() => setEditing(true)}>Setup</button>
        </div>
      </div>

      {err && <div style={{ color: '#f85149', fontSize: 13, marginBottom: 10 }}>{err}</div>}

      {products && products.length === 0 && <StateMessage title="No products" message="The list came back empty." />}

      {products && products.map((p) => (
        <button
          key={p.id}
          className="card"
          onClick={() => {
            haptic('light');
            setPicked(p);
            setQty(1);
            setOrder(null);
          }}
          style={{
            display: 'flex',
            width: '100%',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            marginBottom: 6,
            cursor: 'pointer',
            color: 'inherit',
            textAlign: 'left',
            outline: picked?.id === p.id ? '1px solid #58a6ff' : 'none',
          }}
        >
          <div>
            <div style={{ fontWeight: 600 }}>{p.name || p.id}</div>
            <div style={{ fontSize: 12, opacity: 0.6 }}>
              {p.stock == null ? 'stock unknown' : p.stock === 0 ? 'out of stock' : `${p.stock} in stock`}
            </div>
          </div>
          <div style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
            {p.price != null ? p.price.toFixed(2) : '—'} {p.currency || currency}
          </div>
        </button>
      ))}

      {picked && (
        <div className="card" style={{ marginTop: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>{picked.name || picked.id}</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
            <span style={{ fontSize: 13 }}>Quantity</span>
            <input type="number" min={1} max={50} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} style={{ width: 90 }} />
          </div>
          <div style={{ fontSize: 14, marginBottom: 10 }}>
            Total: <b>{total.toFixed(2)} {picked.currency || currency}</b>
            {balance != null && <span style={{ opacity: 0.6 }}> · balance {balance.toFixed(2)}</span>}
          </div>
          <button className="btn" onClick={buy} disabled={buying || picked.price == null || picked.stock === 0}>
            {buying ? 'Buying…' : 'Buy now'}
          </button>
        </div>
      )}

      {order && order.status === 'purchased' && (
        <div className="card" style={{ marginTop: 12 }}>
          <div style={{ color: '#3fb950', fontWeight: 600, marginBottom: 6 }}>{order.message}</div>
          <pre style={{ overflow: 'auto', fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: '40vh' }}>{order.response || '(empty response)'}</pre>
          <CopyButton text={order.response || ''} />
        </div>
      )}
      {order && order.status !== 'purchased' && (
        <div className="card" style={{ marginTop: 12, color: order.status === 'insufficient' ? '#d29922' : '#f85149' }}>{order.message}</div>
      )}
    </div>
  );
}

function CopyButton({ text }) {
  return (
    <button className="btn btn-ghost" style={{ marginTop: 8 }} onClick={() => navigator.clipboard?.writeText(text || '')}>
      Copy
    </button>
  );
}

function ShopSetup({ profile, onSaved, onCancel }) {
  const start = { ...SHOP_DEFAULTS, ...(profile.shop || {}) };
  const [f, setF] = useState(start);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.put(`/api/apiconsole/profiles/${profile.id}/shop`, f);
      onSaved();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const row = (label, key, placeholder) => (
    <>
      <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 4 }}>{label}</div>
      <input placeholder={placeholder} value={f[key]} onChange={set(key)} style={{ marginBottom: 8 }} />
    </>
  );

  return (
    <div className="card">
      <div style={{ fontWeight: 600, marginBottom: 4 }}>Shop setup</div>
      <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 12 }}>
        Tell the app where this site keeps its product list and how to buy. Use the names from the site's docs.
        Dots reach nested fields, e.g. data.items.
      </div>
      {row('Product list path', 'listPath', '/products')}
      {row('Path to the product list inside the response (blank = response is the list)', 'itemsPath', 'data.items')}
      {row('ID field', 'idField', 'id')}
      {row('Name field', 'nameField', 'name')}
      {row('Price field', 'priceField', 'price')}
      {row('Stock field (optional)', 'stockField', 'stock')}
      {row('Currency field (optional)', 'currencyField', 'currency')}
      {row('Buy method', 'buyMethod', 'POST')}
      {row('Buy path (use {id} if the ID goes in the path)', 'buyPath', '/orders')}
      <div style={{ fontSize: 12, opacity: 0.6, marginBottom: 4 }}>Buy body (JSON, use {'{{id}}'} and {'{{qty}}'})</div>
      <textarea rows={5} value={f.buyBody} onChange={set('buyBody')} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, marginBottom: 8 }} />
      {row('Balance path (optional)', 'balancePath', '/balance')}
      {row('Balance field', 'balanceField', 'balance')}
      {err && <div style={{ color: '#f85149', fontSize: 13, marginBottom: 8 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save setup'}</button>
        {onCancel && <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
}
