import { useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

export default function JsonFormatter() {
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState(null);

  const run = () => {
    setError(null);
    try {
      const obj = JSON.parse(input);
      setOutput(JSON.stringify(obj, null, 2));
    } catch (e) {
      setError(e.message);
      setOutput('');
    }
  };

  return (
    <ToolLayout title="JSON Formatter" error={error}>
      <textarea
        rows={8}
        placeholder="Paste JSON here..."
        value={input}
        onChange={(e) => setInput(e.target.value)}
        style={{ marginBottom: 12, fontFamily: 'monospace' }}
      />
      <button className="btn" onClick={run}>Format</button>
      {output && (
        <>
          <pre className="card" style={{ marginTop: 12, overflow: 'auto' }}>
            {output}
          </pre>
          <CopyButton text={output} />
        </>
      )}
    </ToolLayout>
  );
}
