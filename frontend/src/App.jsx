import { Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import BottomNav from './components/BottomNav.jsx';
import Loading from './components/Loading.jsx';
import StateMessage from './components/StateMessage.jsx';
import { showBackButton } from './telegram/telegram.js';

import Dashboard from './pages/Dashboard.jsx';
import Tools from './pages/Tools.jsx';
import Hosting from './pages/Hosting.jsx';
import ApiLab from './pages/ApiLab.jsx';
import ApiConsole from './pages/ApiConsole.jsx';
import Account from './pages/Account.jsx';
import ProjectDetail from './pages/ProjectDetail.jsx';
import Notifications from './pages/Notifications.jsx';
import ToolRunner from './pages/ToolRunner.jsx';
import Admin from './pages/Admin.jsx';

function Shell() {
  const { loading, error } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // Telegram BackButton — go back on non-root routes
  useEffect(() => {
    const isRoot = location.pathname === '/';
    showBackButton(!isRoot, () => navigate(-1));
    return () => showBackButton(false);
  }, [location.pathname, navigate]);

  if (loading) {
    return (
      <div className="app-main">
        <Loading rows={5} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="app-main">
        <StateMessage title="Can't open StackPilot" message={error} />
      </div>
    );
  }

  return (
    <div className="app-shell">
      <main className="app-main">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/tools" element={<Tools />} />
          <Route path="/tools/:id" element={<ToolRunner />} />
          <Route path="/hosting" element={<Hosting />} />
          <Route path="/hosting/:id" element={<ProjectDetail />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/console" element={<ApiConsole />} />
          <Route path="/apilab" element={<ApiLab />} />
          <Route path="/account" element={<Account />} />
          <Route path="/admin" element={<Admin />} />
          <Route
            path="*"
            element={<StateMessage title="404" message="Page not found" />}
          />
        </Routes>
      </main>
      <BottomNav />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
