import { NavLink } from 'react-router-dom';
import { IdCard, LogOut } from 'lucide-react';
import { NAV_SECTIONS } from '../../app/navigation';
import { useAuth } from '../../hooks/useAuth';

export function Sidebar() {
  const { user, logout } = useAuth();
  if (!user) return null;

  return (
    <aside className="sidebar" aria-label="Primary">
      <div className="brand">
        <span className="brand-mark"><IdCard size={20} /></span>
        CampusID
      </div>
      <nav>
        {NAV_SECTIONS.map((section) => {
          const items = section.items.filter((i) => i.roles.includes(user.role));
          if (items.length === 0) return null;
          return (
            <div key={section.label}>
              {section.label && <div className="nav-label">{section.label}</div>}
              {items.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                  <Icon size={18} />
                  {label}
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>
      <div className="sidebar-footer">
        <div style={{ color: '#e2e8f0', fontWeight: 600 }}>{user.name}</div>
        <div style={{ marginBottom: 10 }}>{user.role === 'MAIN_ADMIN' ? 'Main admin' : 'School admin'}</div>
        <button type="button" className="nav-link" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', padding: '6px 0' }} onClick={() => void logout()}>
          <LogOut size={16} /> Sign out
        </button>
      </div>
    </aside>
  );
}
