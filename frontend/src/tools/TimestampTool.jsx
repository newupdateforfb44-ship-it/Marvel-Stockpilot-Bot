import { useState } from 'react';
import ToolLayout from './ToolLayout.jsx';

export default function TimestampTool() {
  const [ts, setTs] = useState(Math.floor(Date.now() / 1000));
  const [iso, setIso] = useState(new Date().toISOString());

  const fromTs = (v) => {
    const n = parseInt(v, 10);
    if (isNaN(n)) return;
    setTs(n);
    setIso(new Date(n * 1000).toISOString());
  };

  const fromIso = (v) => {
    const d = new Date(v);
    if (isNaN(d.getTime())) return;
    setIso(v);
    setTs(Math.floor(d.getTime() / 1000));
  };

  return (
    <ToolLayout title="Timestamp Converter">
      <label style={{ fontSize: 13, opacity: 0.7 }}>Unix seconds</label>
      <input
        value={ts}
        onChange={(e) => fromTs(e.target.value)}
        style={{ marginBottom: 12 }}
      />
      <label style={{ fontSize: 13, opacity: 0.7 }}>ISO date</label>
      <input
        value={iso}
        onChange={(e) => fromIso(e.target.value)}
        style={{ marginBottom: 12 }}
      />
      <div className="card" style={{ fontSize: 13 }}>
        Now: <code>{Math.floor(Date.now() / 1000)}</code>
      </div>
    </ToolLayout>
  );
}
