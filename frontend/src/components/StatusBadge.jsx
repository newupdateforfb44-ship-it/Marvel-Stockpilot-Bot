const COLORS = {
  running: '#3fb950',
  deploying: '#d29922',
  crashed: '#f85149',
  stopped: '#8b949e',
  created: '#8b949e',
};

export default function StatusBadge({ status }) {
  const s = status || 'created';
  const color = COLORS[s] || COLORS.created;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
      {s}
    </span>
  );
}
