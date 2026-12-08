import { useState } from 'react';
import ToolLayout from './ToolLayout.jsx';

function b64url(str) {
  const pad = str + '='.repeat((4 - (str.length % 4)) % 4);
  return atob(pad.replace(/-/g, '+').replace(/_/g, '/'));
}

export default function JwtDecodeTool() {
  const [token, setToken] = useState('');
  const [header, setHeader] = useState(null);
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState(null);

  const run = () => {
    setError(null);
    setHeader(null);
    setPayload(null);
    const parts = token.trim().split('.');
    if (parts.length < 2) return setError('Not a JWT (need header.payload.signature)');
    try {
      setHeader(JSON.parse(b64url(parts[0])));
      setPayload(JSON.parse(b64url(parts[1])));
    } catch (e) {
      setError('Failed to decode: ' + e.message);
    }
  };

  return (
    <ToolLayout title="JWT Decoder" error={error}>
      <div className="card" style={{ fontSize: 12, color: '#d29922', marginBottom: 12 }}>
        Decoding does not verify the signature. Do not trust unverified tokens.
      </div>
      <textarea
        rows={4}
        placeholder="Paste JWT..."
        value={token}
        onChange={(e) => setToken(e.target.value)}
        style={{ marginBottom: 12, fontFamily: 'monospace' }}
      />
      <button className="btn" onClick={run}>Decode</button>
      {header && (
        <pre className="card" style={{ marginTop: 12, overflow: 'auto' }}>
          <strong>Header:</strong>{'\n'}{JSON.stringify(header, null, 2)}
        </pre>
      )}
      {payload && (
        <pre className="card" style={{ marginTop: 12, overflow: 'auto' }}>
          <strong>Payload:</strong>{'\n'}{JSON.stringify(payload, null, 2)}
        </pre>
      )}
    </ToolLayout>
  );
}
