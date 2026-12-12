import { useMemo, useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s * 100, l * 100];
}

function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = Math.min(100, Math.max(0, s)) / 100;
  l = Math.min(100, Math.max(0, l)) / 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export default function PaletteGen() {
  const [base, setBase] = useState('#2563eb');

  const palette = useMemo(() => {
    if (!/^#[0-9a-f]{6}$/i.test(base)) return null;
    const [h, s] = hexToHsl(base.toLowerCase());
    const shades = [96, 88, 76, 64, 52, 42, 32, 22, 12].map((l) => ({ name: `${l}`, hex: hslToHex(h, s, l) }));
    const schemes = {
      Complementary: [hslToHex(h, s, 50), hslToHex(h + 180, s, 50)],
      Analogous: [hslToHex(h - 30, s, 50), hslToHex(h, s, 50), hslToHex(h + 30, s, 50)],
      Triadic: [hslToHex(h, s, 50), hslToHex(h + 120, s, 50), hslToHex(h + 240, s, 50)],
    };
    return { shades, schemes };
  }, [base]);

  const Swatch = ({ hex }) => (
    <button
      onClick={() => navigator.clipboard?.writeText(hex)}
      title="Tap to copy"
      style={{ flex: 1, minWidth: 48, height: 56, background: hex, border: 0, borderRadius: 6, color: '#000', fontSize: 10, cursor: 'pointer' }}
    >
      {hex}
    </button>
  );

  return (
    <ToolLayout title="Colour Palette">
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(base) ? base : '#000000'} onChange={(e) => setBase(e.target.value)} style={{ width: 56, height: 40, padding: 2 }} />
        <input value={base} onChange={(e) => setBase(e.target.value)} style={{ fontFamily: 'monospace' }} />
      </div>
      {!palette && <div style={{ fontSize: 13, opacity: 0.6 }}>Enter a 6-digit hex colour like #2563eb.</div>}
      {palette && (
        <>
          <div style={{ fontSize: 13, opacity: 0.7, marginBottom: 6 }}>Shades (light → dark)</div>
          <div style={{ display: 'flex', gap: 4, marginBottom: 14 }}>{palette.shades.map((c) => <Swatch key={c.name} hex={c.hex} />)}</div>
          {Object.entries(palette.schemes).map(([name, colours]) => (
            <div key={name} style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 13, opacity: 0.7, marginBottom: 6 }}>{name}</div>
              <div style={{ display: 'flex', gap: 4 }}>{colours.map((c) => <Swatch key={c} hex={c} />)}</div>
            </div>
          ))}
          <CopyButton text={[...palette.shades.map((c) => c.hex)].join(', ')} />
          <div style={{ fontSize: 12, opacity: 0.6, marginTop: 6 }}>Tap a swatch to copy its hex code. Check text pairs with the Contrast Checker.</div>
        </>
      )}
    </ToolLayout>
  );
}
