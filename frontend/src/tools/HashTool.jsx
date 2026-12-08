import { useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

async function hash(algo, text) {
  const enc = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest(algo, enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export default function HashTool() {
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [algo, setAlgo] = useState('SHA-256');

  const run = async () => {
    if (!input) return;
    try {
      setOutput(await hash(algo, input));
    } catch {
      setOutput('');
    }
  };

  return (
    <ToolLayout title="Hash Generator">
      <select value={algo} onChange={(e) => setAlgo(e.target.value)} style={{ marginBottom: 12 }}>
        <option>SHA-256</option>
        <option>SHA-1</option>
        <option>SHA-512</option>
      </select>
      <textarea
        rows={4}
        placeholder="Text to hash..."
        value={input}
        onChange={(e) => setInput(e.target.value)}
        style={{ marginBottom: 12, fontFamily: 'monospace' }}
      />
      <button className="btn" onClick={run}>Hash</button>
      {output && (
        <>
          <pre className="card" style={{ marginTop: 12, overflow: 'auto', wordBreak: 'break-all' }}>
            {output}
          </pre>
          <CopyButton text={output} />
        </>
      )}
    </ToolLayout>
  );
}
