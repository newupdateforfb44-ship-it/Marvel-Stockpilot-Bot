import { useMemo, useState } from 'react';
import ToolLayout from './ToolLayout.jsx';

function hexToRgb(hex) {
  let h = hex.replace(/^#/, '').trim();
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function luminance([r, g, b]) {
  const f = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export default function ContrastChecker() {
  const [fg, setFg] = useState('#1f2937');
  const [bg, setBg] = useState('#ffffff');

  const r = useMemo(() => {
    const a = hexToRgb(fg);
    const b = hexToRgb(bg);
    if (!a || !b) return { error: 'Use hex colours like #1f2937 or #fff' };
    const l1 = luminance(a);
    const l2 = luminance(b);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return {
      ratio: ratio.toFixed(2),
      aaText: ratio >= 4.5,
      aaLarge: ratio >= 3,
      aaaText: ratio >= 7,
      aaaLarge: ratio >= 4.5,
    };
  }, [fg, bg]);

  const pill = (ok, label) => (
    <div style={{ color: ok ? '#3fb950' : '#f85149', fontSize: 14 }}>{ok ? '✓' : '✗'} {label}</div>
  );

  return (
    <ToolLayout title="Contrast Checker" error={r.error}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
        <input placeholder="Text colour" value={fg} onChange={(e) => setFg(e.target.value)} />
        <input placeholder="Background" value={bg} onChange={(e) => setBg(e.target.value)} />
      </div>
      <div style={{ background: /^#?[0-9a-f]{3,6}$/i.test(bg) ? bg : '#fff', color: /^#?[0-9a-f]{3,6}$/i.test(fg) ? fg : '#000', padding: 16, borderRadius: 8, marginBottom: 12 }}>
        Sample text for checking readability
      </div>
      {r.ratio && (
        <div className="card">
          <div style={{ fontWeight: 600, marginBottom: 8 }}>Contrast {r.ratio} : 1</div>
          {pill(r.aaText, 'AA normal text (4.5:1)')}
          {pill(r.aaLarge, 'AA large text (3:1)')}
          {pill(r.aaaText, 'AAA normal text (7:1)')}
          {pill(r.aaaLarge, 'AAA large text (4.5:1)')}
        </div>
      )}
    </ToolLayout>
  );
}
