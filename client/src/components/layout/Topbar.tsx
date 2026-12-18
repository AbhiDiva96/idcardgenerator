import { useSchoolScope, useAuth } from '../../hooks/useAuth';
import { ThemeToggle } from './ThemeToggle';

export function Topbar() {
  const { user, setActiveSchoolId } = useAuth();
  const { isMainAdmin, isVendor, schools, activeSchoolId, activeSchool } = useSchoolScope();

  return (
    <header className="topbar">
      <span className="brand-mark topbar-brand" aria-hidden><img src="/avcreationlogo.png" alt="" /></span>
      {user && <strong className="topbar-title">{isMainAdmin ? 'Admin dashboard' : isVendor ? 'Vendor dashboard' : 'School dashboard'}</strong>}
      {isMainAdmin || schools.length > 1 ? (
        <div className="school-switch">
          <label htmlFor="school-switch" className="muted">School</label>
          <select id="school-switch" className="select" value={activeSchoolId} onChange={(e) => setActiveSchoolId(e.target.value)}>
            {isMainAdmin && <option value="">All schools</option>}
            {schools.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      ) : (
        <strong className="school-name-bar">{activeSchool?.name ?? 'No school yet'}</strong>
      )}
      <ThemeToggle />
    </header>
  );
}
