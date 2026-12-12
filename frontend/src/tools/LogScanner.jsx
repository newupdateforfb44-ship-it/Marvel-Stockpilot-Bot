import { useMemo, useState } from 'react';
import ToolLayout from './ToolLayout.jsx';

const LEVEL = /\b(fatal|error|exception|traceback|warn(?:ing)?)\b/i;

// Collapse numbers, hex ids, and UUIDs so repeated errors group together
const normalise = (line) =>
  line
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '<uuid>')
    .replace(/0x[0-9a-f]+/gi, '<hex>')
    .replace(/\d+/g, '<n>')
    .trim()
    .slice(0, 200);

export default function LogScanner() {
  const [text, setText] = useState('');

  const r = useMemo(() => {
    const lines = text.split('\n').slice(0, 20000);
    const hits = lines.filter((l) => LEVEL.test(l));
    const groups = new Map();
    for (const l of hits) {
      const k = normalise(l);
      groups.set(k, (groups.get(k) || 0) + 1);
    }
    const top = [...groups.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const firstTrace = lines.findIndex((l) => /traceback|^\s+at\s/i.test(l));
    return {
      total: lines.length,
      hits: hits.length,
      top,
      firstError: hits[0] || '',
      trace: firstTrace >= 0 ? lines.slice(firstTrace, firstTrace + 15).join('\n') : '',
    };
  }, [text]);

  return (
    <ToolLayout title="Log Scanner">
      <textarea rows={8} placeholder="Paste log output here" value={text} onChange={(e) => setText(e.target.value)} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, marginBottom: 12 }} />
      {text && (
        <>
          <div className="card" style={{ marginBottom: 10, fontSize: 13 }}>
            {r.total} lines · {r.hits} errors or warnings
          </div>
          {r.firstError && (
            <>
              <div style={{ fontSize: 13, opacity: 0.7, marginBottom: 4 }}>First problem</div>
              <pre className="card" style={{ overflow: 'auto', fontSize: 12, whiteSpace: 'pre-wrap' }}>{r.firstError}</pre>
            </>
          )}
          {r.top.length > 0 && (
            <>
              <div style={{ fontSize: 13, opacity: 0.7, margin: '10px 0 4px' }}>Most repeated</div>
              {r.top.map(([msg, n]) => (
                <div key={msg} className="card" style={{ marginBottom: 6, fontSize: 12, fontFamily: 'monospace', wordBreak: 'break-all' }}>
                  <b>×{n}</b> {msg}
                </div>
              ))}
            </>
          )}
          {r.trace && (
            <>
              <div style={{ fontSize: 13, opacity: 0.7, margin: '10px 0 4px' }}>Stack trace</div>
              <pre className="card" style={{ overflow: 'auto', fontSize: 12, whiteSpace: 'pre-wrap' }}>{r.trace}</pre>
            </>
          )}
        </>
      )}
    </ToolLayout>
  );
}
