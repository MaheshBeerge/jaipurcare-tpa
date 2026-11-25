import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Building2,
  CalendarClock,
  FileText,
  LogOut,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Layout({ title, children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const isStaffOrAdmin = user?.role === 'staff' || user?.role === 'admin';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-badge">JC</div>
          <div>
            <div className="brand-title">JaipurCare TPA</div>
            <div className="brand-sub">PinkCity Clinic Network</div>
          </div>
        </div>

        <nav className="nav-links">
          <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Activity size={17} /> Overview
          </NavLink>
          <NavLink to="/appointments" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <CalendarClock size={17} /> Appointments
          </NavLink>
          <NavLink to="/prescriptions" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <FileText size={17} /> E-Prescriptions
          </NavLink>
          <NavLink to="/patients" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Users size={17} /> Patients &amp; Docs
          </NavLink>
          <NavLink to="/admissions" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Building2 size={17} /> Admissions &amp; Labs
          </NavLink>
          {isStaffOrAdmin && (
            <NavLink to="/admin" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <BarChart3 size={17} /> TPA Analytics
            </NavLink>
          )}
        </nav>

        <div className="sidebar-footer">
          <div style={{ fontWeight: 600 }}>{user?.fullName}</div>
          <div style={{ color: '#94a3b8', fontSize: 12, marginBottom: 10 }}>
            Role: <strong style={{ color: '#5eead4', textTransform: 'uppercase' }}>{user?.role}</strong>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={handleLogout} style={{ width: '100%', justifyContent: 'center' }}>
            <LogOut size={14} /> Sign Out
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <h1 style={{ margin: 0, fontSize: 20 }}>{title}</h1>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            4 Partner Hospitals · Jaipur Health Network
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
