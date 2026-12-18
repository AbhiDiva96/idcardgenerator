import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, CheckCircle2, Download, GraduationCap, Mail, Pencil, Phone, Plus, Power, Search, UserRound } from 'lucide-react';
import { api } from '../../core/api';
import { ApiError } from '../../core/http/ApiError';
import { useAsync } from '../../hooks/useAsync';
import { useToast } from '../../hooks/useToast';
import { useAuth, useSchoolScope } from '../../hooks/useAuth';
import type { SchoolSummary } from '../../types/api';
import { ActiveBadge, Alert, Avatar, Button, Card, ConfirmDialog, EmptyState, LinkButton, PageHeader, StatCard } from '../../components/ui';
import { SchoolFormModal } from './SchoolFormModal';

export default function SchoolsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const { refreshUser, setActiveSchoolId } = useAuth();
  const { isVendor } = useSchoolScope();
  const { data: schools, loading, error, reload } = useAsync(() => api.schools.list(), []);
  const [editing, setEditing] = useState<SchoolSummary | 'new' | null>(null);
  const [toggling, setToggling] = useState<SchoolSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');

  const confirmToggle = async () => {
    if (!toggling) return;
    setBusy(true);
    try {
      await api.schools.update(toggling.id, { isActive: !toggling.isActive });
      toast.success(toggling.isActive ? 'School deactivated' : 'School activated');
      setToggling(null);
      void reload(true);
    } catch (err) {
      toast.error(ApiError.messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const studentsOf = (s: SchoolSummary) => s.activeStudentCount ?? s._count?.students ?? 0;
  const totals = useMemo(() => ({
    schools: schools?.length ?? 0,
    active: schools?.filter((s) => s.isActive).length ?? 0,
    students: schools?.reduce((n, s) => n + studentsOf(s), 0) ?? 0,
  }), [schools]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (schools ?? []).filter((s) =>
      (status === 'all' || (status === 'active') === s.isActive) &&
      (!q || [s.name, s.code, s.principalName, s.phone, s.email].some((v) => v?.toLowerCase().includes(q))));
  }, [schools, query, status]);

  const openStudents = (s: SchoolSummary) => { setActiveSchoolId(s.id); navigate('/students'); };

  return (
    <>
      <PageHeader
        title="Schools"
        description={isVendor ? 'Schools you have registered. You can add their students, but not download data.' : 'Each school is an isolated tenant with its own students, templates and admins.'}
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>Add school</Button>}
      />
      {error && <Alert tone="danger">{error}</Alert>}

      {!loading && !!schools?.length && (
        <div className="grid cols-3" style={{ marginBottom: 20 }}>
          <StatCard icon={<Building2 size={20} />} label="Schools" value={totals.schools} />
          <StatCard icon={<CheckCircle2 size={20} />} label="Active schools" value={totals.active} />
          <StatCard icon={<GraduationCap size={20} />} label="Active students" value={totals.students.toLocaleString()} />
        </div>
      )}

      <Card>
        <div className="toolbar">
          <div className="search">
            <Search size={16} />
            <input className="input" type="search" placeholder="Search by name, code, principal or contact" aria-label="Search schools" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <select className="select" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
        {loading ? (
          <div className="school-grid">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 190, borderRadius: 14 }} />)}</div>
        ) : !schools?.length ? (
          <EmptyState icon={<Building2 size={24} />} title="No schools yet" description="Create the first school to start adding students." action={<Button variant="primary" onClick={() => setEditing('new')}>Add school</Button>} />
        ) : !shown.length ? (
          <EmptyState icon={<Search size={24} />} title="No schools match" description="Try a different name or status." action={<Button onClick={() => { setQuery(''); setStatus('all'); }}>Clear filters</Button>} />
        ) : (
          <div className="school-grid">
            {shown.map((s) => (
              <article key={s.id} className={`school-card ${s.isActive ? '' : 'inactive'}`} style={{ ['--school-accent' as string]: s.primaryColor }}>
                <div className="school-card-head">
                  <Avatar name={s.name} size="lg" square src={s.logoFileId ? api.fileUrl(s.logoFileId) : null} />
                  <div className="school-card-title">
                    <h3>{s.name}</h3>
                    <span className="mono faint">{s.code}</span>
                  </div>
                  <ActiveBadge active={s.isActive} />
                </div>
                <ul className="school-card-info">
                  <li><UserRound size={14} /> {s.principalName || <span className="faint">No principal added</span>}</li>
                  <li><Phone size={14} /> {s.phone || <span className="faint">No phone</span>}</li>
                  <li><Mail size={14} /> {s.email || <span className="faint">No email</span>}</li>
                </ul>
                <div className="school-card-stats">
                  <span><strong>{studentsOf(s).toLocaleString()}</strong> students</span>
                  <span><strong>{s._count?.cardTemplates ?? 0}</strong> designs</span>
                  {!isVendor && <span className="faint">{s.createdBy ? (s.createdBy.role === 'VENDOR' ? `Vendor · ${s.createdBy.name}` : s.createdBy.name) : 'Added by admin'}</span>}
                </div>
                <div className="school-card-actions">
                  <Button size="sm" variant="primary" icon={<GraduationCap size={14} />} onClick={() => openStudents(s)}>Students</Button>
                  {!isVendor && <LinkButton size="sm" href={api.schools.exportStudentsUrl(s.id)} icon={<Download size={14} />} download>Export</LinkButton>}
                  <span className="grow" />
                  <Button size="sm" title="Edit" aria-label={`Edit ${s.name}`} icon={<Pencil size={14} />} onClick={() => setEditing(s)} />
                  {!isVendor && <Button size="sm" className={s.isActive ? 'btn-soft-danger' : 'btn-soft-success'} title={s.isActive ? 'Deactivate' : 'Activate'} aria-label={s.isActive ? `Deactivate ${s.name}` : `Activate ${s.name}`} icon={<Power size={14} />} onClick={() => setToggling(s)} />}
                </div>
              </article>
            ))}
          </div>
        )}
      </Card>

      {editing && (
        <SchoolFormModal school={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(true); void refreshUser(); }} />
      )}
      {toggling && (
        <ConfirmDialog
          title={toggling.isActive ? 'Deactivate school?' : 'Activate school?'}
          message={toggling.isActive ? `${toggling.name}'s admins will lose access until it is activated again. No data is deleted.` : `${toggling.name} will become available again.`}
          confirmLabel={toggling.isActive ? 'Deactivate' : 'Activate'}
          danger={toggling.isActive}
          loading={busy}
          onConfirm={() => void confirmToggle()}
          onCancel={() => setToggling(null)}
        />
      )}
    </>
  );
}
