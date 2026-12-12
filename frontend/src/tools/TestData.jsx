import { useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

// Test data only: names are generic and emails use the reserved example.com domain.
const FIRST = ['Ana', 'Ben', 'Chloe', 'Daniel', 'Eva', 'Farid', 'Grace', 'Hiro', 'Ines', 'Jonah', 'Kira', 'Liam'];
const LAST = ['Adams', 'Brooks', 'Chen', 'Diaz', 'Evans', 'Fischer', 'Garcia', 'Hughes', 'Ito', 'Jones'];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const between = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

export default function TestData() {
  const [count, setCount] = useState(5);
  const [format, setFormat] = useState('json');
  const [rows, setRows] = useState(null);

  const generate = () => {
    const n = Math.max(1, Math.min(500, Number(count) || 1));
    const out = [];
    for (let i = 0; i < n; i++) {
      const first = pick(FIRST);
      const last = pick(LAST);
      out.push({
        id: crypto.randomUUID(),
        name: `${first} ${last}`,
        email: `${first.toLowerCase()}.${last.toLowerCase()}${between(1, 999)}@example.com`,
        price: (between(100, 99999) / 100).toFixed(2),
        stock: between(0, 50),
        active: Math.random() > 0.3,
        createdAt: new Date(Date.now() - between(0, 365) * 86400000).toISOString().slice(0, 10),
      });
    }
    setRows(out);
  };

  const text = rows
    ? format === 'json'
      ? JSON.stringify(rows, null, 2)
      : [Object.keys(rows[0]).join(','), ...rows.map((r) => Object.values(r).map((v) => (String(v).includes(',') ? `"${v}"` : v)).join(','))].join('\n')
    : '';

  return (
    <ToolLayout title="Test Data Generator">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
        <input type="number" min={1} max={500} value={count} onChange={(e) => setCount(e.target.value)} placeholder="Rows" />
        <select value={format} onChange={(e) => setFormat(e.target.value)}>
          <option value="json">JSON</option>
          <option value="csv">CSV</option>
        </select>
      </div>
      <button className="btn" onClick={generate}>Generate</button>
      {text && (
        <>
          <pre className="card" style={{ overflow: 'auto', fontSize: 11, maxHeight: '45vh', marginTop: 12 }}>{text}</pre>
          <CopyButton text={text} />
        </>
      )}
    </ToolLayout>
  );
}
