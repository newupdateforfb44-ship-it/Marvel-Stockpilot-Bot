import { useMemo, useRef, useState } from 'react';
import { api } from '../api/client.js';
import ToolLayout from './ToolLayout.jsx';
import { FORMAT_LABEL, VERDICT, buildEnvOutput, matchHost, makeValue, missingRequired } from '../lib/deployAdvisor.js';

const MAX_MB = 25;
const LEVEL_COLOR = { error: '#f85149', warn: '#d29922', info: '#58a6ff' };
const SHAPE_LABEL = { server: 'Web server', static: 'Static site', worker: 'Background process (bot)', none: 'Library' };

function copy(text) {
  try { navigator.clipboard?.writeText(text || ''); } catch { /* ignore */ }
}

function download(name, content) {
  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name.split('/').pop().replace(/[^A-Za-z0-9._-]/g, '_') || 'file.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Pill({ children, color = '#8b949e', title }) {
  return (
    <span title={title} style={{ display: 'inline-block', fontSize: 11, padding: '1px 8px', borderRadius: 99, border: `1px solid ${color}`, color, marginRight: 6, marginBottom: 4, whiteSpace: 'nowrap' }}>
      {children}
    </span>
  );
}

function CodeBox({ code, label }) {
  const [done, setDone] = useState(false);
  return (
    <div style={{ position: 'relative', marginTop: 8 }}>
      <pre style={{ margin: 0, padding: 10, overflow: 'auto', fontSize: 12, background: 'rgba(0,0,0,0.3)', borderRadius: 8, maxHeight: 340 }}>{code}</pre>
      <button
        className="btn btn-ghost"
        style={{ position: 'absolute', top: 4, right: 4, padding: '2px 8px', fontSize: 11 }}
        onClick={() => { copy(code); setDone(true); setTimeout(() => setDone(false), 1200); }}
        aria-label={`Copy ${label || 'code'}`}
      >
        {done ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

/* ----------------------------------------------------------------- scan summary */
export function ScanSummary({ scan }) {
  return (
    <div>
      <div className="card" style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>{scan.projectName}</div>
        <div style={{ fontSize: 12, opacity: 0.6 }}>
          {scan.fileCount} files scanned · {scan.components.length} part{scan.components.length === 1 ? '' : 's'} found
          {scan.rootFolderStripped ? ' · top folder ignored' : ''}
        </div>
      </div>

      {scan.components.map((c) => (
        <div key={c.id} className="card" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ fontWeight: 600 }}>{c.name}{c.dir ? <span style={{ opacity: 0.5, fontWeight: 400 }}> /{c.dir}</span> : null}</div>
            <div>
              <Pill color="#58a6ff">{c.frameworkLabel}</Pill>
              <Pill>{SHAPE_LABEL[c.shape] || c.shape}</Pill>
            </div>
          </div>
          <div style={{ fontSize: 12, marginTop: 6, fontFamily: 'monospace', opacity: 0.85, lineHeight: 1.7 }}>
            {c.commands.install ? <div>install: {c.commands.install}</div> : null}
            {c.commands.build ? <div>build: {c.commands.build}</div> : null}
            {c.commands.start ? <div>start: {c.commands.start}</div> : null}
            {c.shape === 'static' && c.commands.outputDir ? <div>output folder: {c.commands.outputDir}</div> : null}
          </div>
          <div style={{ marginTop: 8 }}>
            {c.runtime ? <Pill title="Language version">{c.runtime.name} {c.runtime.declared || c.runtime.suggested}</Pill> : null}
            {(c.serviceList || []).map((s) => <Pill key={s.id} color="#a371f7" title={s.setup}>needs {s.name}</Pill>)}
            {(c.integrations || []).map((i) => <Pill key={i} color="#3fb950">{i}</Pill>)}
            {c.alwaysOn ? <Pill color="#d29922" title="Has a bot or scheduled jobs, so it must stay running">must stay awake</Pill> : null}
            {c.websockets ? <Pill color="#d29922">WebSockets</Pill> : null}
            <Pill>{c.env.length} env variable{c.env.length === 1 ? '' : 's'}</Pill>
          </div>
        </div>
      ))}

      {scan.warnings.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Things to fix or know ({scan.warnings.length})</div>
          {scan.warnings.map((w, i) => (
            <div key={i} className="card" style={{ marginBottom: 8, borderLeft: `3px solid ${LEVEL_COLOR[w.level] || '#8b949e'}` }}>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{w.title}</div>
              <div style={{ fontSize: 12, opacity: 0.8, marginTop: 4, whiteSpace: 'pre-wrap' }}>{w.detail}</div>
              {w.files?.length > 0 && <div style={{ fontSize: 11, opacity: 0.55, marginTop: 4, fontFamily: 'monospace' }}>{w.files.join(' · ')}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- env variables */
function EnvVar({ v, value, onChange }) {
  const [show, setShow] = useState(false);
  const secret = v.secret;
  return (
    <div className="card" style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <code style={{ fontWeight: 700, fontSize: 13, wordBreak: 'break-all' }}>{v.name}</code>
        <span>
          {v.required ? <Pill color="#f85149">required</Pill> : <Pill>optional</Pill>}
          {v.buildTime ? <Pill color="#58a6ff" title="Read while the site is being built">build-time</Pill> : null}
          {secret ? <Pill color="#a371f7">secret</Pill> : null}
        </span>
      </div>
      <div style={{ fontSize: 13, marginTop: 4 }}>{v.title}</div>
      <div style={{ fontSize: 12, opacity: 0.7, marginTop: 2 }}>{v.desc}</div>
      {v.note && <div style={{ fontSize: 12, marginTop: 4, opacity: 0.8 }}>From your project: “{v.note}”</div>}
      <div style={{ fontSize: 12, marginTop: 6, lineHeight: 1.5 }}><b>Where to get it:</b> {v.how}</div>
      {v.example && <div style={{ fontSize: 11, marginTop: 4, opacity: 0.55, fontFamily: 'monospace', wordBreak: 'break-all' }}>e.g. {v.example}</div>}
      {v.hasDefault && !v.required && <div style={{ fontSize: 11, marginTop: 4, opacity: 0.6 }}>The code has a fallback, so you can leave this empty.</div>}
      <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
        <input
          type={secret && !show ? 'password' : 'text'}
          value={value || ''}
          placeholder={v.suggested ? `suggested: ${v.suggested}` : 'type your value'}
          onChange={(e) => onChange(v.name, e.target.value.replace(/[\r\n]/g, ''))}
          autoComplete="off"
          spellCheck={false}
          style={{ flex: '1 1 180px', fontFamily: 'monospace', fontSize: 12 }}
          aria-label={`Value for ${v.name}`}
        />
        {secret && <button className="btn btn-ghost" onClick={() => setShow(!show)} style={{ fontSize: 12 }}>{show ? 'Hide' : 'Show'}</button>}
        {v.suggested && !value && <button className="btn btn-ghost" onClick={() => onChange(v.name, v.suggested)} style={{ fontSize: 12 }}>Use suggested</button>}
        {(v.generate || []).map((f) => (
          <button key={f} className="btn btn-ghost" style={{ fontSize: 12 }} onClick={() => onChange(v.name, makeValue(f))}>{FORMAT_LABEL[f] || 'Generate'}</button>
        ))}
      </div>
    </div>
  );
}

export function EnvSection({ scan, host, values, setValue }) {
  const comps = scan.components.filter((c) => c.env.length);
  if (!comps.length) return <div className="card" style={{ fontSize: 13 }}>No environment variables found in the code. Nothing to set.</div>;
  return (
    <div>
      <div style={{ fontSize: 12, opacity: 0.65, marginBottom: 8 }}>
        Fill what you have. Values stay in this browser tab only: they are never uploaded or saved. Then copy the block into {host.name}. {host.envHow}
      </div>
      {scan.shared.length > 0 && (
        <div className="card" style={{ marginBottom: 8, fontSize: 12 }}>
          Same value needed in several parts: <b>{scan.shared.map((s) => s.name).join(', ')}</b>. Fill it once here and it is reused.
        </div>
      )}
      {comps.map((c) => {
        const miss = missingRequired(c.env, values);
        const out = host.envFormat === 'none' ? '' : buildEnvOutput(c.env, values, host.envFormat);
        const groups = {};
        for (const v of c.env) (groups[v.group] ||= []).push(v);
        return (
          <div key={c.id} style={{ marginBottom: 18 }}>
            <div style={{ fontWeight: 600, margin: '8px 0' }}>
              {c.name} <span style={{ fontWeight: 400, opacity: 0.6, fontSize: 12 }}>
                ({c.env.filter((v) => v.required).length - miss.length}/{c.env.filter((v) => v.required).length} required filled)
              </span>
            </div>
            {c.platformVars?.length > 0 && (
              <div style={{ fontSize: 12, opacity: 0.65, marginBottom: 6 }}>Set by the host for you, do NOT add: {c.platformVars.join(', ')}.</div>
            )}
            {Object.entries(groups).map(([g, list]) => (
              <div key={g}>
                <div style={{ fontSize: 12, opacity: 0.5, margin: '10px 0 4px', textTransform: 'uppercase', letterSpacing: 0.5 }}>{g}</div>
                {list.map((v) => <EnvVar key={v.name} v={v} value={values[v.name]} onChange={setValue} />)}
              </div>
            ))}
            {host.envFormat !== 'none' && (
              <div className="card" style={{ marginTop: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>
                  {host.envFormat === 'fly' ? 'Fly command' : host.envFormat === 'heroku' ? 'Heroku command' : '.env block'} for {c.name}
                </div>
                {out ? <CodeBox code={out} label=".env block" /> : <div style={{ fontSize: 12, opacity: 0.6, marginTop: 4 }}>Fill in some values above and the block appears here.</div>}
                {miss.length > 0 && <div style={{ fontSize: 12, color: '#d29922', marginTop: 6 }}>Still missing (required): {miss.join(', ')}</div>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------------- guide */
function Steps({ steps }) {
  const [done, setDone] = useState({});
  return (
    <div>
      {steps.map((s, i) => (
        <div key={i} className="card" style={{ marginBottom: 8, opacity: done[i] ? 0.55 : 1 }}>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
            <input type="checkbox" checked={!!done[i]} onChange={() => setDone({ ...done, [i]: !done[i] })} style={{ marginTop: 4, width: 'auto', flex: '0 0 auto', padding: 0 }} aria-label={`Mark step ${i + 1} done`} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{i + 1}. {s.title}</div>
              {s.body && <div style={{ fontSize: 13, marginTop: 4, whiteSpace: 'pre-wrap', lineHeight: 1.55, opacity: 0.9 }}>{s.body}</div>}
            </div>
          </label>
          {s.code && <CodeBox code={s.code} />}
        </div>
      ))}
    </div>
  );
}

function Files({ files }) {
  if (!files.length) return null;
  return (
    <div>
      {files.map((f, i) => (
        <div key={i} className="card" style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div><code style={{ fontWeight: 700, fontSize: 13 }}>{f.name}</code> <span style={{ fontSize: 12, opacity: 0.55 }}>{f.where ? `→ ${f.where}` : ''}</span></div>
            <button className="btn btn-ghost" style={{ fontSize: 12, padding: '2px 10px' }} onClick={() => download(f.name, f.content)}>Download</button>
          </div>
          {f.note && <div style={{ fontSize: 12, opacity: 0.7, marginTop: 4 }}>{f.note}</div>}
          <CodeBox code={f.content} label={f.name} />
        </div>
      ))}
    </div>
  );
}

export function GuideView({ scan, host, values, setValue }) {
  const v = VERDICT[host.verdict] || VERDICT.ok;
  const [tab, setTab] = useState('steps');
  const envCount = scan.components.reduce((n, c) => n + c.env.length, 0);
  const tabs = host.verdict === 'no' ? [] : [['steps', `Steps (${host.steps.length})`], ['env', `Environment (${envCount})`], ['files', `Files (${host.files.length})`]];
  return (
    <div>
      <div className="card" style={{ borderLeft: `4px solid ${v.color}`, marginBottom: 12 }}>
        <div style={{ fontWeight: 700 }}><span style={{ color: v.color }}>{v.mark} {v.label}</span> · {host.name}</div>
        <div style={{ fontSize: 13, marginTop: 4 }}>{host.summary}</div>
        <div style={{ fontSize: 12, opacity: 0.65, marginTop: 4 }}>{host.tagline} {host.free}</div>
      </div>

      <div style={{ marginBottom: 12 }}>
        {host.reasons.map((r, i) => {
          const c = VERDICT[r.level] || VERDICT.ok;
          return (
            <div key={i} style={{ fontSize: 13, marginBottom: 6, display: 'flex', gap: 8 }}>
              <span style={{ color: c.color, fontWeight: 700 }}>{c.mark}</span>
              <span><b>{r.component}</b>{r.mode ? ` (${r.mode})` : ''}: {r.text}</span>
            </div>
          );
        })}
        {host.cautions.map((x, i) => (
          <div key={`c${i}`} style={{ fontSize: 13, marginBottom: 6, display: 'flex', gap: 8 }}>
            <span style={{ color: '#d29922', fontWeight: 700 }}>!</span><span>{x.text}</span>
          </div>
        ))}
        {host.alternatives.length > 0 && <div style={{ fontSize: 12, opacity: 0.7 }}>Try instead: {host.alternatives.join(', ')} (tap them above).</div>}
      </div>

      {tabs.length > 0 && (
        <>
          <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
            {tabs.map(([id, label]) => <button key={id} className={tab === id ? 'btn' : 'btn btn-ghost'} onClick={() => setTab(id)}>{label}</button>)}
          </div>
          {tab === 'steps' && <Steps steps={host.steps} />}
          {tab === 'env' && <EnvSection scan={scan} host={host} values={values} setValue={setValue} />}
          {tab === 'files' && (host.files.length ? <Files files={host.files} /> : <div className="card" style={{ fontSize: 13 }}>No extra files needed for {host.name}.</div>)}
        </>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- fix my zip */
export function FixPanel({ fixes, host, selected, toggle, onDownload, busy, message }) {
  if (!fixes.length) return null;
  const count = fixes.filter((f) => selected[f.id] && !(f.needsHost && !host)).length;
  return (
    <div>
      <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 8 }}>
        Tick what you want repaired and download a corrected copy of your ZIP. Only mechanical, safe edits are automated; your original is never touched. Anything that needs your judgment (a leaked key, a localhost URL) is listed in DEPLOY-NOTES.md inside the new ZIP.
      </div>
      {fixes.map((f) => {
        const blocked = f.needsHost && (!host || host.verdict === 'no' || !host.files.length);
        return (
          <label key={f.id} className="card" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 8, cursor: blocked ? 'default' : 'pointer', opacity: blocked ? 0.5 : 1 }}>
            <input
              type="checkbox"
              checked={!!selected[f.id] && !blocked}
              disabled={blocked}
              onChange={() => toggle(f.id)}
              style={{ marginTop: 4, width: 'auto', flex: '0 0 auto', padding: 0 }}
              aria-label={f.title}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{f.title}</div>
              <div style={{ fontSize: 12, opacity: 0.75, marginTop: 2, lineHeight: 1.5 }}>
                {f.detail}
                {f.needsHost && !host ? ' (Pick a host above first.)' : ''}
                {f.needsHost && host && !host.files.length ? ` (${host.name} needs no extra files.)` : ''}
              </div>
            </div>
          </label>
        );
      })}
      <button className="btn" disabled={busy || count === 0} onClick={onDownload} style={{ width: '100%', marginTop: 4 }}>
        {busy ? 'Fixing…' : `Download fixed ZIP (${count} fix${count === 1 ? '' : 'es'})`}
      </button>
      {message && <div role="status" style={{ fontSize: 12, marginTop: 8, color: '#3fb950' }}>{message}</div>}
    </div>
  );
}

/* ----------------------------------------------------------------- page */
export default function DeployAdvisor() {
  const [phase, setPhase] = useState('idle'); // idle | scanning | done
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [fileName, setFileName] = useState('');
  const [hostId, setHostId] = useState('');
  const [query, setQuery] = useState('');
  const [values, setValues] = useState({});
  const [drag, setDrag] = useState(false);
  const input = useRef(null);
  const fileRef = useRef(null);
  const [selected, setSelected] = useState({});
  const [fixBusy, setFixBusy] = useState(false);
  const [fixMsg, setFixMsg] = useState('');

  const hosts = data?.hosts || [];
  const host = useMemo(() => hosts.find((h) => h.id === hostId) || null, [hosts, hostId]);

  const scanFile = async (file) => {
    if (!file) return;
    setError('');
    if (!/\.zip$/i.test(file.name)) return setError('Please choose a .zip file.');
    if (file.size > MAX_MB * 1024 * 1024) return setError(`That ZIP is over ${MAX_MB}MB. Leave out node_modules, build folders and media, then zip again.`);
    setPhase('scanning'); setFileName(file.name);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const d = await api.upload('/api/deployguide/scan', fd);
      fileRef.current = file;
      setSelected(Object.fromEntries((d.fixes || []).map((f) => [f.id, !!f.default])));
      setFixMsg('');
      setData(d); setHostId(''); setQuery(''); setValues({}); setPhase('done');
    } catch (e) {
      setError(e.message || 'Scan failed'); setPhase('idle');
    }
  };

  const reset = () => { fileRef.current = null; setSelected({}); setFixMsg(''); setData(null); setPhase('idle'); setHostId(''); setQuery(''); setValues({}); setError(''); if (input.current) input.current.value = ''; };
  const setValue = (name, val) => setValues((p) => ({ ...p, [name]: val }));

  const chooseHost = (id) => {
    setHostId(id);
    setFixMsg('');
    // switch on fixes that matter for this host (for example the bot keep-alive on Render)
    setSelected((prev) => {
      const next = { ...prev };
      for (const f of data?.fixes || []) if ((f.recommendedFor || []).includes(id)) next[f.id] = true;
      return next;
    });
  };

  const toggleFix = (id) => setSelected((p) => ({ ...p, [id]: !p[id] }));

  const downloadFixed = async () => {
    if (!fileRef.current) return;
    setFixBusy(true); setFixMsg(''); setError('');
    try {
      const ids = (data.fixes || []).filter((f) => selected[f.id] && !(f.needsHost && !host)).map((f) => f.id);
      const fd = new FormData();
      fd.append('file', fileRef.current);
      fd.append('host', hostId || '');
      fd.append('fixes', JSON.stringify(ids));
      const { blob, filename, summary } = await api.uploadBlob('/api/deployguide/fix', fd);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setFixMsg(`Downloaded ${filename}. ${summary ? summary.applied.length : ids.length} fix(es) applied${summary && summary.remaining ? `, ${summary.remaining} issue(s) still need you (see DEPLOY-NOTES.md inside)` : ', nothing else to fix automatically'}.${ids.includes('remove-env') ? ' If the old ZIP with your .env was ever shared, regenerate those keys.' : ''}`);
    } catch (e) {
      setError(e.message || 'Could not build the fixed ZIP');
    } finally {
      setFixBusy(false);
    }
  };

  const onQuery = (text) => {
    setQuery(text);
    const m = matchHost(text, hosts);
    if (m) chooseHost(m.id);
  };

  return (
    <ToolLayout title="Deploy Advisor" error={error} loading={phase === 'scanning'}>
      <div style={{ fontSize: 13, opacity: 0.75, marginBottom: 12 }}>
        Upload your project ZIP. It is scanned with fixed rules (no AI): stack, commands, every environment variable and what can break. Then say where you want to host it and get the exact steps, variables and config files for that place. Nothing is stored.
      </div>

      {phase !== 'done' && (
        <div
          className="card"
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); scanFile(e.dataTransfer.files?.[0]); }}
          style={{ textAlign: 'center', padding: 28, border: drag ? '2px dashed #58a6ff' : '2px dashed rgba(255,255,255,0.15)' }}
        >
          <div style={{ fontSize: 34 }}>📦</div>
          <div style={{ margin: '8px 0 12px' }}>{phase === 'scanning' ? `Scanning ${fileName}…` : 'Drop a ZIP here or choose one'}</div>
          <button className="btn" disabled={phase === 'scanning'} onClick={() => input.current?.click()}>Choose ZIP</button>
          <input ref={input} type="file" accept=".zip,application/zip" style={{ display: 'none' }} onChange={(e) => scanFile(e.target.files?.[0])} />
          <div style={{ fontSize: 11, opacity: 0.5, marginTop: 10 }}>Up to {MAX_MB}MB. Leave out node_modules and .env.</div>
        </div>
      )}

      {phase === 'done' && data && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ fontSize: 13, opacity: 0.7 }}>{fileName}</div>
            <button className="btn btn-ghost" onClick={reset}>Scan another ZIP</button>
          </div>

          <h2 style={{ fontSize: 15, margin: '4px 0 8px' }}>1. What I found</h2>
          <ScanSummary scan={data.scan} />

          <h2 style={{ fontSize: 15, margin: '22px 0 8px' }}>2. Where do you want to host it?</h2>
          <input
            placeholder="Type a host (Render, Heroku, Namecheap, VPS…) or pick one"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            style={{ marginBottom: 10 }}
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
            {hosts.map((h) => {
              const v = VERDICT[h.verdict] || VERDICT.ok;
              const on = h.id === hostId;
              return (
                <button
                  key={h.id}
                  className={on ? 'btn' : 'btn btn-ghost'}
                  onClick={() => { chooseHost(h.id); setQuery(''); }}
                  style={{ fontSize: 12, padding: '6px 10px' }}
                  aria-pressed={on}
                  title={`${v.label}: ${h.summary}`}
                >
                  <span style={{ color: on ? 'inherit' : v.color, fontWeight: 700 }}>{v.mark}</span> {h.name}
                </button>
              );
            })}
          </div>
          {query && !matchHost(query, hosts) && (
            <div className="card" style={{ fontSize: 13, marginBottom: 12 }}>
              I don't have a guide for “{query}”. If it is a plain Linux server use <b>VPS</b>, if it is cPanel-style web hosting use <b>cPanel</b>, and if it runs containers use <b>Docker</b>.
            </div>
          )}

          {host && (
            <>
              <h2 style={{ fontSize: 15, margin: '10px 0 8px' }}>3. Your guide for {host.name}</h2>
              <GuideView key={host.id} scan={data.scan} host={host} values={values} setValue={setValue} />
            </>
          )}
          {!host && <div style={{ fontSize: 12, opacity: 0.55 }}>✓ great fit · ~ works with notes · ◐ only part fits · ✕ not suitable</div>}

          <h2 style={{ fontSize: 15, margin: '26px 0 8px' }}>{host ? '4' : '3'}. Get a fixed ZIP</h2>
          <FixPanel fixes={data.fixes || []} host={host} selected={selected} toggle={toggleFix} onDownload={downloadFixed} busy={fixBusy} message={fixMsg} />
        </>
      )}
    </ToolLayout>
  );
}
