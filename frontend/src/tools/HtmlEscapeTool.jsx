import { useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

const escape = (s) =>
  s.replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);

const unescape = (s) =>
  s.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ({
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
  })[m]);

export default function HtmlEscapeTool() {
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');

  return (
    <ToolLayout title="HTML Escape / Unescape">
      <textarea
        rows={6}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        style={{ marginBottom: 12, fontFamily: 'monospace' }}
      />
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn" onClick={() => setOutput(escape(input))}>Escape</button>
        <button className="btn btn-ghost" onClick={() => setOutput(unescape(input))}>Unescape</button>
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
