import { useAuth } from '../context/AuthContext.jsx';

export default function Account() {
  const { user, role } = useAuth();
  return (
    <div>
      <h1 className="page-title">Account</h1>
      <div className="card">
        <div style={{ fontWeight: 700, marginBottom: 4 }}>
          {user?.firstName} {user?.lastName}
        </div>
        {user?.username && (
          <div style={{ opacity: 0.7 }}>@{user.username}</div>
        )}
        <div style={{ marginTop: 12, fontSize: 13, opacity: 0.6 }}>
          Telegram ID: {user?.id} · Role: {role}
        </div>
      </div>
    </div>
  );
}
