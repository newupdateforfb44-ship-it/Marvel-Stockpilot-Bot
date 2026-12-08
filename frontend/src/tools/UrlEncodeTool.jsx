import { useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

export default function UrlEncodeTool() {
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');

  return (
    <ToolLayout title="URL Encode / Decode">
      <textarea
        rows={6}
        placeholder="Text or URL..."
        value={input}
        onChange={(e) => setInput(e.target.value)}
        style={{ marginBottom: 12, fontFamily: 'monospace' }}
      />
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn" onClick={() => setOutput(encodeURIComponent(input))}>
          Encode
        </button>
        <button className="btn btn-ghost" onClick={() => setOutput(decodeURIComponent(input))}>
          Decode
        </button>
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
