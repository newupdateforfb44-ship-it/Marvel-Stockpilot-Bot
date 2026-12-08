import { useState } from 'react';
import ToolLayout, { CopyButton } from './ToolLayout.jsx';

export default function UuidTool() {
  const [list, setList] = useState([]);

  const gen = () => {
    const id = crypto.randomUUID();
    setList((l) => [id, ...l].slice(0, 20));
  };

  return (
    <ToolLayout title="UUID Generator">
      <button className="btn" onClick={gen}>Generate UUID</button>
      {list.length > 0 && (
        <div style={{ marginTop: 16, display: 'grid', gap: 8 }}>
          {list.map((id) => (
            <div key={id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <code style={{ fontSize: 12, wordBreak: 'break-all' }}>{id}</code>
              <button className="btn btn-ghost" onClick={() => navigator.clipboard?.writeText(id)}>
                Copy
              </button>
            </div>
          ))}
        </div>
      )}
    </ToolLayout>
  );
}
