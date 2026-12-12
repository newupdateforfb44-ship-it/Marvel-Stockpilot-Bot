import { useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

const words = (s) =>
  s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);

export default function SlugCase() {
  const [text, setText] = useState('My New Product: Gift Card 2026!');
  const w = words(text);
  const forms = {
    'URL slug': text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    'camelCase': w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1).toLowerCase() : x.toLowerCase())).join(''),
    'PascalCase': w.map((x) => x[0].toUpperCase() + x.slice(1).toLowerCase()).join(''),
    'snake_case': w.map((x) => x.toLowerCase()).join('_'),
    'CONSTANT_CASE': w.map((x) => x.toUpperCase()).join('_'),
    'kebab-case': w.map((x) => x.toLowerCase()).join('-'),
    'Title Case': w.map((x) => x[0].toUpperCase() + x.slice(1).toLowerCase()).join(' '),
  };
  return (
    <ToolLayout title="Slug & Case Converter">
      <input value={text} onChange={(e) => setText(e.target.value)} style={{ marginBottom: 12 }} />
      {Object.entries(forms).map(([label, out]) => (
        <div key={label} className="card" style={{ marginBottom: 6 }}>
          <div style={{ fontSize: 12, opacity: 0.6 }}>{label}</div>
          <div style={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>{out || '—'}</div>
          {out && <CopyButton text={out} />}
        </div>
      ))}
    </ToolLayout>
  );
}
