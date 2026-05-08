import React from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { AdminPlansPage } from './pages/AdminPlansPage';

export default function App() {
  return (
    <>
      <nav className="nav">
        <div className="nav-brand"><span className="dot" /><strong>QRA Admin</strong></div>
        <NavLink to="/admin/dashboard">Dashboard</NavLink>
        <NavLink to="/admin/users">Usuários</NavLink>
        <NavLink to="/admin/plans">Planos</NavLink>
      </nav>
      <Routes>
        <Route path="*" element={<AdminDashboardPage />} />
        <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
        <Route path="/admin/users" element={<AdminUsersPage />} />
        <Route path="/admin/plans" element={<AdminPlansPage />} />
      </Routes>
    </>
  );
}
