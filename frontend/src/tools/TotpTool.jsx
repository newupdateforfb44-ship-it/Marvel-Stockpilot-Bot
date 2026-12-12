import { useEffect, useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

// Secret is kept only in this component's memory: it is not stored or sent anywhere.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32ToBytes(s) {
  const clean = s.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const c of clean) {
    const idx = B32.indexOf(c);
    if (idx < 0) throw new Error('Secret must be base32 (A-Z and 2-7)');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  if (!out.length) throw new Error('Enter the secret key');
  return new Uint8Array(out);
}

async function totp(secret, digits = 6, period = 30) {
  const key = await crypto.subtle.importKey('raw', base32ToBytes(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const counter = Math.floor(Date.now() / 1000 / period);
  const buf = new ArrayBuffer(8);
  new DataView(buf).setUint32(4, counter >>> 0); // high 32 bits stay 0 for dates here
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
  const off = sig[sig.length - 1] & 0x0f;
  const bin = ((sig[off] & 0x7f) << 24) | (sig[off + 1] << 16) | (sig[off + 2] << 8) | sig[off + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export default function TotpTool() {
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [left, setLeft] = useState(30);
  const [err, setErr] = useState(null);

  useEffect(() => {
    if (!secret.trim()) {
      setCode('');
      return undefined;
    }
    let alive = true;
    const tick = async () => {
      try {
        const c = await totp(secret);
        if (alive) {
          setCode(c);
          setErr(null);
        }
      } catch (e) {
        if (alive) setErr(e.message);
      }
      setLeft(30 - (Math.floor(Date.now() / 1000) % 30));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [secret]);

  return (
    <ToolLayout title="Two-Factor Code (TOTP)" error={err}>
      <input placeholder="Secret key (base32, from the site's 2FA setup)" value={secret} onChange={(e) => setSecret(e.target.value)} style={{ marginBottom: 12, fontFamily: 'monospace' }} autoComplete="off" />
      {code && (
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 32, fontWeight: 700, letterSpacing: 4, fontFamily: 'monospace' }}>{code.slice(0, 3)} {code.slice(3)}</div>
          <div style={{ fontSize: 12, opacity: 0.6, marginTop: 4 }}>changes in {left}s</div>
          <CopyButton text={code} />
        </div>
      )}
      <div style={{ fontSize: 12, opacity: 0.6, marginTop: 10 }}>The secret is held only while this page is open. Nothing is saved.</div>
    </ToolLayout>
  );
}
