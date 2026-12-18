import React from 'react';
import DashboardSketch from './DashboardSketch';

// Lightweight dashboard wrapper — farming modules removed.
const Dashboard = ({ user, onLogout }) => {
  return <DashboardSketch user={user} onLogout={onLogout} />;
}

export default Dashboard;