import { useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

const SETS = {
  lower: 'abcdefghijkmnopqrstuvwxyz',
  upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  digits: '23456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?',
};

function generate(length, use) {
  const pool = Object.keys(SETS).filter((k) => use[k]).map((k) => SETS[k]).join('');
  if (!pool) throw new Error('Pick at least one character set');
  const out = [];
  const rnd = new Uint32Array(length);
  crypto.getRandomValues(rnd);
  for (let i = 0; i < length; i++) out.push(pool[rnd[i] % pool.length]);
  return out.join('');
}

export default function PasswordGen() {
  const [length, setLength] = useState(20);
  const [use, setUse] = useState({ lower: true, upper: true, digits: true, symbols: true });
  const [pw, setPw] = useState('');
  const [err, setErr] = useState(null);

  const run = () => {
    try {
      setErr(null);
      setPw(generate(length, use));
    } catch (e) {
      setErr(e.message);
    }
  };

  return (
    <ToolLayout title="Password Generator" error={err}>
      <div style={{ fontSize: 13, marginBottom: 6 }}>Length: {length}</div>
      <input type="range" min={8} max={64} value={length} onChange={(e) => setLength(Number(e.target.value))} style={{ marginBottom: 12 }} />
      {Object.keys(SETS).map((k) => (
        <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, marginBottom: 6 }}>
          <input type="checkbox" checked={use[k]} onChange={(e) => setUse({ ...use, [k]: e.target.checked })} style={{ width: 'auto' }} />
          {k}
        </label>
      ))}
      <button className="btn" onClick={run} style={{ marginTop: 8 }}>Generate</button>
      {pw && (
        <div className="card" style={{ marginTop: 12, fontFamily: 'monospace', wordBreak: 'break-all' }}>
          {pw}
          <div><CopyButton text={pw} /></div>
        </div>
      )}
    </ToolLayout>
  );
}
