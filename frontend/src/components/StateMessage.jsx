export default function StateMessage({ title, message, action }) {
  return (
    <div className="state">
      {title && <div style={{ fontWeight: 700, marginBottom: 6 }}>{title}</div>}
      {message && <div>{message}</div>}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
}
