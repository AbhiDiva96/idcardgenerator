import { IdCard } from 'lucide-react';
import { useSchoolScope, useAuth } from '../../hooks/useAuth';

export function Topbar() {
  const { setActiveSchoolId } = useAuth();
  const { isMainAdmin, schools, activeSchoolId, activeSchool } = useSchoolScope();

  return (
    <header className="topbar">
      <span className="brand-mark topbar-brand" aria-hidden><IdCard size={20} /></span>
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
        <strong className="school-name-bar">{activeSchool?.name ?? 'No school assigned'}</strong>
      )}
    </header>
  );
}
