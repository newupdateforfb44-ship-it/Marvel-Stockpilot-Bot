import { useMemo, useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

// RFC-4180-style CSV: quoted fields, doubled quotes, commas and newlines inside quotes
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (q) throw new Error('Unclosed quote in CSV');
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

const esc = (v) => {
  const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export default function CsvJson() {
  const [mode, setMode] = useState('csv2json');
  const [input, setInput] = useState('name,price\n"Key, Windows",5.00\n"eSIM ""1GB""",12');

  const result = useMemo(() => {
    try {
      if (mode === 'csv2json') {
        const rows = parseCsv(input);
        if (rows.length < 2) return { output: '[]' };
        const [head, ...body] = rows;
        return { output: JSON.stringify(body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? '']))), null, 2) };
      }
      const data = JSON.parse(input);
      if (!Array.isArray(data)) throw new Error('JSON must be an array of objects');
      const cols = [...new Set(data.flatMap((o) => Object.keys(o || {})))];
      const lines = [cols.map(esc).join(',')];
      for (const o of data) lines.push(cols.map((c) => esc(o?.[c])).join(','));
      return { output: lines.join('\n') };
    } catch (e) {
      return { error: e.message };
    }
  }, [mode, input]);

  return (
    <ToolLayout title="CSV ↔ JSON" error={result.error}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
        <button className={mode === 'csv2json' ? 'btn' : 'btn btn-ghost'} onClick={() => setMode('csv2json')}>CSV → JSON</button>
        <button className={mode === 'json2csv' ? 'btn' : 'btn btn-ghost'} onClick={() => setMode('json2csv')}>JSON → CSV</button>
      </div>
      <textarea rows={7} value={input} onChange={(e) => setInput(e.target.value)} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} />
      {result.output && (
        <>
          <pre className="card" style={{ overflow: 'auto', fontSize: 12, maxHeight: '40vh', marginTop: 10 }}>{result.output}</pre>
          <CopyButton text={result.output} />
        </>
      )}
    </ToolLayout>
  );
}
