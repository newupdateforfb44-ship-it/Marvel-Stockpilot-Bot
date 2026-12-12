import { useMemo, useState } from 'react';
import ToolLayout from './ToolLayout.jsx';

// Line diff via longest common subsequence (inputs capped at 1500 lines each)
function diffLines(a, b) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ t: ' ', s: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ t: '-', s: a[i++] });
    } else {
      out.push({ t: '+', s: b[j++] });
    }
  }
  while (i < n) out.push({ t: '-', s: a[i++] });
  while (j < m) out.push({ t: '+', s: b[j++] });
  return out;
}

export default function TextDiff() {
  const [left, setLeft] = useState('');
  const [right, setRight] = useState('');
  const [onlyChanges, setOnlyChanges] = useState(true);

  const result = useMemo(() => {
    const a = left.split('\n');
    const b = right.split('\n');
    if (a.length > 1500 || b.length > 1500) return { error: 'Each side is limited to 1500 lines.' };
    return { rows: diffLines(a, b) };
  }, [left, right]);

  const rows = (result.rows || []).filter((r) => !onlyChanges || r.t !== ' ');
  const colour = { '+': '#3fb950', '-': '#f85149', ' ': 'inherit' };

  return (
    <ToolLayout title="Text Diff" error={result.error}>
      <textarea rows={6} placeholder="Original" value={left} onChange={(e) => setLeft(e.target.value)} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, marginBottom: 8 }} />
      <textarea rows={6} placeholder="Changed" value={right} onChange={(e) => setRight(e.target.value)} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, marginBottom: 8 }} />
      <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
        <input type="checkbox" checked={onlyChanges} onChange={(e) => setOnlyChanges(e.target.checked)} style={{ width: 'auto' }} /> Only show changed lines
      </label>
      {result.rows && (
        <pre className="card" style={{ overflow: 'auto', fontSize: 12, maxHeight: '50vh', whiteSpace: 'pre-wrap' }}>
          {rows.length === 0 ? 'No differences.' : rows.map((r, i) => (
            <div key={i} style={{ color: colour[r.t] }}>{r.t} {r.s}</div>
          ))}
        </pre>
      )}
    </ToolLayout>
  );
}
