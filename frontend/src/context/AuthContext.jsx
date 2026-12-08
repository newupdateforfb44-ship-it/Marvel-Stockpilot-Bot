import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { isInTelegram, applyTelegramTheme } from '../telegram/telegram.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState('user');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    applyTelegramTheme();

    if (!isInTelegram()) {
      setError('Open StackPilot inside Telegram.');
      setLoading(false);
      return;
    }

    api
      .post('/api/auth/login')
      .then((data) => {
        setUser(data.user);
        setRole(data.role);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const value = {
    user,
    role,
    isAdmin: role === 'admin',
    loading,
    error,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
}
