import { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu } from 'lucide-react';
import { NAV_SECTIONS } from '../../app/navigation';
import { useAuth } from '../../hooks/useAuth';
import { Button, Modal } from '../ui';

// shorter words so four tabs and "More" fit a narrow phone
const SHORT: Record<string, string> = { '/templates': 'Designs', '/cards': 'Print' };

/** Phone and tablet navigation: the main screens as tabs, everything else under "More". */
export function BottomNav() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  if (!user) return null;

  const [main, ...rest] = NAV_SECTIONS.map((s) => s.items.filter((i) => i.roles.includes(user.role)));
  const more = rest.flat();
  const inMore = more.some((i) => pathname.startsWith(i.to));

  return (
    <>
      <nav className="bottom-nav" aria-label="Primary">
        {main.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `tab-link ${isActive ? 'active' : ''}`}>
            <Icon size={22} />
            {SHORT[to] ?? label}
          </NavLink>
        ))}
        <button type="button" className={`tab-link ${inMore ? 'active' : ''}`} onClick={() => setOpen(true)}>
          <Menu size={22} />
          {more.length ? 'More' : 'Account'}
        </button>
      </nav>

      {open && (
        <Modal title={more.length ? 'More' : 'Account'} size="sm" onClose={() => setOpen(false)}>
          <div className="stack" style={{ gap: 8 }}>
            {more.map(({ to, label, icon: Icon }) => (
              <Button key={to} icon={<Icon size={18} />} onClick={() => { setOpen(false); navigate(to); }}>{label}</Button>
            ))}
            <div className="muted" style={{ padding: '8px 2px' }}>
              <strong>{user.name}</strong>
              <div>{user.role === 'MAIN_ADMIN' ? 'Main admin' : user.role === 'VENDOR' ? 'Vendor' : 'School admin'}</div>
            </div>
            <Button icon={<LogOut size={18} />} onClick={() => void logout()}>Sign out</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
