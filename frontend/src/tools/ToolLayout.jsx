export default function ToolLayout({ title, children, error, loading, onCopy }) {
  return (
    <div>
      <h1 className="page-title">{title}</h1>
      {children}
      {loading && <div className="state">Working...</div>}
      {error && (
        <div className="card" style={{ color: '#f85149', marginTop: 12 }}>
          {error}
        </div>
      )}
    </div>
  );
}

export function CopyButton({ text }) {
  const copy = () => {
    navigator.clipboard?.writeText(text || '');
  };
  return (
    <button className="btn btn-ghost" onClick={copy} style={{ marginTop: 8 }}>
      Copy
    </button>
  );
}
