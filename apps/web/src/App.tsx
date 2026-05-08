import React from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { TablesPage } from './pages/TablesPage';
import { StrategiesPage } from './pages/StrategiesPage';
import { ReportsPage } from './pages/ReportsPage';
import { BillingPage } from './pages/BillingPage';
import { SettingsPage } from './pages/SettingsPage';
import { LegacyAnalyzerPage } from './pages/LegacyAnalyzerPage';

const links = [
  ['/login', 'Login'],
  ['/register', 'Cadastro'],
  ['/dashboard', 'Dashboard'],
  ['/tables', 'Mesas'],
  ['/strategies', 'Estratégias'],
  ['/reports', 'Relatórios'],
  ['/billing', 'Plano'],
  ['/settings', 'Configurações'],
  ['/legacy', 'Legacy']
] as const;

export default function App() {
  return (
    <div className="app-shell">
      <nav className="nav">
        <div className="brand">
          <span className="brand-dot" />
          <div>
            <div className="brand-title">Quantum Roulette Analyzer</div>
            <div className="brand-subtitle">Premium Live Intelligence</div>
          </div>
        </div>
        <div className="nav-links">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to}>{label}</NavLink>
          ))}
        </div>
      </nav>
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/tables" element={<TablesPage />} />
        <Route path="/strategies" element={<StrategiesPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/billing" element={<BillingPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/legacy" element={<LegacyAnalyzerPage />} />
      </Routes>
    </div>
  );
}
