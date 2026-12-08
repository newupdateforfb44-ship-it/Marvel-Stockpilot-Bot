import { useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

export default function Base64Tool() {
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState(null);

  const encode = () => {
    setError(null);
    try {
      setOutput(btoa(unescape(encodeURIComponent(input))));
    } catch (e) {
      setError(e.message);
    }
  };

  const decode = () => {
    setError(null);
    try {
      setOutput(decodeURIComponent(escape(atob(input))));
    } catch (e) {
      setError('Invalid base64');
    }
  };

  return (
    <ToolLayout title="Base64 Encode / Decode" error={error}>
      <textarea
        rows={6}
        placeholder="Text or base64..."
        value={input}
        onChange={(e) => setInput(e.target.value)}
        style={{ marginBottom: 12, fontFamily: 'monospace' }}
      />
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn" onClick={encode}>Encode</button>
        <button className="btn btn-ghost" onClick={decode}>Decode</button>
      </div>
      {output && (
        <>
          <pre className="card" style={{ marginTop: 12, overflow: 'auto' }}>{output}</pre>
          <CopyButton text={output} />
        </>
      )}
    </ToolLayout>
  );
}
