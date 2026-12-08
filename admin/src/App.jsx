import React, { useState } from 'react';
import { getStoredAdminUser, getAdminToken, clearAdminSession } from './lib/api';
import AdminLogin from './components/AdminLogin';
import AdminDashboard from './components/AdminDashboard';
import './admin.css';

export default function App() {
  const [session, setSession] = useState(() => {
    try {
      const storedUser = getStoredAdminUser();
      const storedToken = getAdminToken();
      if (storedUser && storedToken) {
        return { user: storedUser };
      }
    } catch (e) {}
    return null;
  });

  const handleLogout = () => {
    clearAdminSession();
    setSession(null);
  };

  if (!session) {
    return (
      <AdminLogin
        onLoginSuccess={(user) => setSession({ user })}
      />
    );
  }

  return (
    <AdminDashboard
      user={session.user}
      onLogout={handleLogout}
    />
  );
}
