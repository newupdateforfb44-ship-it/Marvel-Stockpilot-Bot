import { useMemo, useState } from 'react';
import ToolLayout from './ToolLayout.jsx';

export default function RegexTester() {
  const [pattern, setPattern] = useState('(\\w+)@(\\w+\\.\\w+)');
  const [flags, setFlags] = useState('g');
  const [text, setText] = useState('contact: ana@shop.com, bo@mail.net');

  const result = useMemo(() => {
    if (!pattern) return { matches: [] };
    try {
      const re = new RegExp(pattern, flags.includes('g') ? flags : flags + 'g');
      const matches = [];
      for (const m of text.slice(0, 20000).matchAll(re)) {
        matches.push({ index: m.index, match: m[0], groups: m.slice(1) });
        if (matches.length >= 200) break;
      }
      return { matches };
    } catch (e) {
      return { error: e.message, matches: [] };
    }
  }, [pattern, flags, text]);

  return (
    <ToolLayout title="Regex Tester" error={result.error}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px', gap: 8, marginBottom: 8 }}>
        <input placeholder="Pattern" value={pattern} onChange={(e) => setPattern(e.target.value)} style={{ fontFamily: 'monospace' }} />
        <input placeholder="flags" value={flags} onChange={(e) => setFlags(e.target.value.replace(/[^gimsuy]/g, ''))} />
      </div>
      <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} />
      <div style={{ marginTop: 10, fontSize: 13, opacity: 0.8 }}>{result.matches.length} match{result.matches.length === 1 ? '' : 'es'}</div>
      {result.matches.map((m, i) => (
        <div key={i} className="card" style={{ marginTop: 6, fontSize: 12, fontFamily: 'monospace', wordBreak: 'break-all' }}>
          <div>at {m.index}: <b>{m.match}</b></div>
          {m.groups.length > 0 && <div style={{ opacity: 0.7 }}>groups: {m.groups.map((g, j) => `$${j + 1}=${g ?? 'undefined'}`).join('  ')}</div>}
        </div>
      ))}
    </ToolLayout>
  );
}
