import { useCallback, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, GraduationCap, IdCard, Pencil, Plus, Power, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import { api } from '../../core/api';
import { ApiError } from '../../core/http/ApiError';
import { useAsync } from '../../hooks/useAsync';
import { useAuth, useSchoolScope } from '../../hooks/useAuth';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useToast } from '../../hooks/useToast';
import { StudentModel } from '../../models/StudentModel';
import type { SchoolSummary, Student, StudentListQuery } from '../../types/api';
import { ActiveBadge, Alert, Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, PageHeader, Pagination, TableSkeleton } from '../../components/ui';
import { customFieldsOf } from '../templates/customFields';
import { ImportModal } from '../imports/ImportModal';
import { SchoolStudentsList } from '../schools/SchoolStudentsList';
import { StudentFormModal } from './StudentFormModal';
import { StudentCardPreviewModal } from './StudentCardPreviewModal';

const PAGE_SIZE = 20;

/** The main admin picks a school first; school admins go straight to their students. */
export default function StudentsPage() {
  const { isMainAdmin, isVendor, activeSchoolId, schools: ownSchools } = useSchoolScope();
  const { setActiveSchoolId } = useAuth();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [importing, setImporting] = useState(() => Boolean((location.state as { openImport?: boolean } | null)?.openImport));
  const schoolId = activeSchoolId || (isMainAdmin ? (params.get('school') ?? '') : '');
  // fetched fresh: the list cached at sign-in misses schools added since, and has no student counts
  const { data: fetched, error, reload } = useAsync(() => api.schools.list(), []);
  const schools = fetched ?? ownSchools;

  const closeImport = useCallback(() => {
    setImporting(false);
    navigate({ search: location.search }, { replace: true, state: null });
    void reload(true);
  }, [navigate, location.search, reload]);

  const back = () => {
    setActiveSchoolId('');
    setParams({});
  };

  if (isMainAdmin && !schoolId) {
    return (
      <>
        <PageHeader title="Students" description="Student records, school by school." actions={<Button icon={<Upload size={16} />} onClick={() => setImporting(true)}>Import Excel</Button>} />
        {error && <Alert tone="danger">{error}</Alert>}
        <SchoolStudentsList schools={fetched} />
        {importing && <ImportModal onClose={closeImport} />}
      </>
    );
  }
  if (!isMainAdmin && !schoolId) {
    return (
      <>
        <PageHeader title="Students" />
        <Card><EmptyState icon={<GraduationCap size={24} />} title="No school yet" description={isVendor ? 'Register a school first, then you can add its students.' : 'No school is assigned to your account. Ask the main admin to assign one.'} action={isVendor ? <Link className="btn btn-primary" to="/schools">Register a school</Link> : undefined} /></Card>
      </>
    );
  }
  return <StudentList key={schoolId} schoolId={schoolId} schools={schools} onBack={isMainAdmin ? back : undefined} />;
}

interface ListProps {
  /** '' only for a school admin with several schools and none selected. */
  schoolId: string;
  schools: SchoolSummary[];
  onBack?: () => void;
}

function StudentList({ schoolId, schools, onBack }: ListProps) {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  // other screens can link straight to the import popup
  const [importing, setImporting] = useState(() => Boolean((location.state as { openImport?: boolean } | null)?.openImport));
  const { isMainAdmin } = useSchoolScope();
  const school = schools.find((s) => s.id === schoolId);

  const [search, setSearch] = useState('');
  const [className, setClassName] = useState('');
  const [section, setSection] = useState('');
  const [status, setStatus] = useState<StudentListQuery['status']>('ACTIVE');
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(search.trim());

  const [selected, setSelected] = useState<Set<string>>(new Set());
  // the home screen can link straight to the add form
  const [editing, setEditing] = useState<Student | 'new' | null>(() => ((location.state as { openAdd?: boolean } | null)?.openAdd ? 'new' : null));
  const [toggling, setToggling] = useState<Student | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [previewing, setPreviewing] = useState<Student | null>(null);
  // stable reference: Modal re-runs its focus effect whenever onClose changes
  const closePreview = useCallback(() => setPreviewing(null), []);

  const { data, loading, error, reload } = useAsync(
    () => api.students.list({ schoolId: schoolId || undefined, q, className, section, status, page, pageSize: PAGE_SIZE }),
    [schoolId, q, className, section, status, page]
  );

  // columns for the extra details this school's card designs ask for
  const { data: templates } = useAsync(() => (schoolId ? api.templates.list(schoolId) : Promise.resolve([])), [schoolId]);
  const customFields = customFieldsOf(templates ?? []);

  const resetPage = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(1); };
  const rows = data?.students ?? [];
  const pageAllSelected = rows.length > 0 && rows.every((s) => selected.has(s.id));

  const toggleRow = (id: string) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const togglePage = () => setSelected((prev) => {
    const next = new Set(prev);
    rows.forEach((s) => (pageAllSelected ? next.delete(s.id) : next.add(s.id)));
    return next;
  });

  const goGenerate = () => navigate('/cards', { state: { studentIds: [...selected], schoolId } });

  const closeImport = useCallback(() => {
    setImporting(false);
    navigate({ search: location.search }, { replace: true, state: null }); // stay on the same school
    void reload(true); // show the students that were just added
  }, [navigate, location.search, reload]);

  const confirmBulkDelete = async () => {
    setBusy(true);
    try {
      const { deleted, deactivated } = await api.students.bulkDelete([...selected]);
      toast.success([deleted && `${deleted} deleted`, deactivated && `${deactivated} deactivated (already on generated cards)`].filter(Boolean).join(', '));
      setSelected(new Set());
      setConfirmingDelete(false);
      setPage(1);
      void reload(true);
    } catch (err) {
      toast.error(ApiError.messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmToggle = async () => {
    if (!toggling) return;
    setBusy(true);
    try {
      if (toggling.status === 'ACTIVE') await api.students.deactivate(toggling.id);
      else await api.students.reactivate(toggling.id);
      toast.success(toggling.status === 'ACTIVE' ? 'Student deactivated' : 'Student reactivated');
      setToggling(null);
      void reload(true);
    } catch (err) {
      toast.error(ApiError.messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title={isMainAdmin && school ? school.name : 'Students'}
        description="Click a student to see their card."
        actions={<>
          {onBack && <Button icon={<ArrowLeft size={16} />} onClick={onBack}>All schools</Button>}
          <Button icon={<Upload size={16} />} onClick={() => setImporting(true)}>Import Excel</Button>
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>Add student</Button>
        </>}
      />
      {error && <Alert tone="danger">{error}</Alert>}

      <Card>
        <div className="toolbar">
          <div className="search">
            <Search size={16} />
            <input className="input" type="search" placeholder="Search name, admission no., roll no." aria-label="Search students" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <select className="select" aria-label="Class" value={className} onChange={(e) => resetPage(setClassName)(e.target.value)}>
            <option value="">All classes</option>
            {data?.filters.classes.map((c) => <option key={c} value={c}>Class {c}</option>)}
          </select>
          <select className="select" aria-label="Section" value={section} onChange={(e) => resetPage(setSection)(e.target.value)}>
            <option value="">All sections</option>
            {data?.filters.sections.map((s) => <option key={s} value={s}>Section {s}</option>)}
          </select>
          <select className="select" aria-label="Status" value={status} onChange={(e) => resetPage(setStatus)(e.target.value as StudentListQuery['status'])}>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="">All statuses</option>
          </select>
        </div>

        {selected.size > 0 && (
          <div className="toolbar" style={{ background: 'var(--brand-soft)' }}>
            <strong>{selected.size} selected</strong>
            {isMainAdmin && <Button size="sm" variant="primary" icon={<IdCard size={14} />} onClick={goGenerate}>Generate ID cards</Button>}
            <Button size="sm" variant="danger" icon={<Trash2 size={14} />} disabled={selected.size > 500} onClick={() => setConfirmingDelete(true)}>Delete selected</Button>
            <Button size="sm" variant="ghost" icon={<X size={14} />} onClick={() => setSelected(new Set())}>Clear</Button>
          </div>
        )}

        {loading && !data ? (
          <TableSkeleton rows={8} cols={6} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<GraduationCap size={24} />}
            title={q || className || section ? 'No students match your filters' : 'No students yet'}
            description={q || className || section ? 'Try clearing a filter or search term.' : 'Add a student manually or import a whole class from Excel.'}
            action={<Button variant="primary" onClick={() => setEditing('new')}>Add student</Button>}
          />
        ) : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}>
            <table className="table stack-sm has-pick">
              <thead>
                <tr>
                  <th style={{ width: 40 }}><input type="checkbox" aria-label="Select all on this page" checked={pageAllSelected} onChange={togglePage} /></th>
                  <th>Student</th><th>Admission no.</th><th>Class</th><th>Guardian</th>{customFields.map((f) => <th key={f.key}>{f.label}</th>)}{status !== 'ACTIVE' && <th>Status</th>}<th />
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const m = new StudentModel(s);
                  return (
                    <tr
                      key={s.id}
                      className={selected.has(s.id) ? 'selected' : ''}
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => {
                        if (!(e.target as HTMLElement).closest('input, button')) setPreviewing(s);
                      }}
                    >
                      <td className="pick"><input type="checkbox" aria-label={`Select ${m.fullName}`} checked={selected.has(s.id)} onChange={() => toggleRow(s.id)} /></td>
                      <td>
                        <div className="cell-user">
                          <Avatar name={m.fullName} src={m.hasPhoto ? api.fileUrl(s.photoFileId!) : null} />
                          <div>
                            <button type="button" aria-label={`Preview ID card for ${m.fullName}`} onClick={() => setPreviewing(s)} style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                              <strong>{m.fullName}</strong>
                            </button>
                            {!m.hasPhoto && <div><Badge tone="warning">No photo</Badge></div>}
                            {!schoolId && s.school && <div className="faint" style={{ fontSize: 12 }}>{s.school.name}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="mono" data-label="Admission no.">{s.admissionNumber}</td>
                      <td data-label="Class">{m.classLabel}{s.rollNumber ? <span className="faint"> · #{s.rollNumber}</span> : null}</td>
                      <td className="muted" data-label="Guardian">{s.guardianName ?? '—'}</td>
                      {customFields.map((f) => <td key={f.key} className="muted" data-label={f.label}>{s.customFields?.[f.key] || '—'}</td>)}
                      {status !== 'ACTIVE' && <td data-label="Status"><ActiveBadge active={m.isActive} /></td>}
                      <td className="actions">
                        <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                          <Button size="sm" title="Edit" aria-label={`Edit ${m.fullName}`} icon={<Pencil size={14} />} onClick={() => setEditing(s)} />
                          <Button size="sm" className={m.isActive ? 'btn-soft-danger' : 'btn-soft-success'} title={m.isActive ? 'Deactivate' : 'Reactivate'} aria-label={m.isActive ? `Deactivate ${m.fullName}` : `Reactivate ${m.fullName}`} icon={m.isActive ? <Power size={14} /> : <RotateCcw size={14} />} onClick={() => setToggling(s)} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && data.pagination.total > 0 && <Pagination data={data.pagination} onPage={setPage} />}
      </Card>

      {previewing && (
        <StudentCardPreviewModal
          student={previewing}
          school={schools.find((sc) => sc.id === previewing.schoolId)}
          onClose={closePreview}
          onEdit={() => { setEditing(previewing); setPreviewing(null); }}
          onGenerate={!isMainAdmin ? undefined : () => navigate('/cards', { state: { studentIds: [previewing.id], schoolId: previewing.schoolId } })}
        />
      )}
      {editing && (
        <StudentFormModal student={editing === 'new' ? null : editing} schoolId={schoolId} schools={schools} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(true); }} />
      )}
      {importing && <ImportModal initialSchoolId={schoolId} onClose={closeImport} />}
      {confirmingDelete && (
        <ConfirmDialog
          title={`Delete ${selected.size} student${selected.size === 1 ? '' : 's'}?`}
          message="Their records and photos are permanently deleted. This cannot be undone. Students already on generated ID cards are only deactivated, to keep the print history."
          confirmLabel="Delete"
          danger
          loading={busy}
          onConfirm={() => void confirmBulkDelete()}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}
      {toggling && (
        <ConfirmDialog
          title={toggling.status === 'ACTIVE' ? 'Deactivate student?' : 'Reactivate student?'}
          message={toggling.status === 'ACTIVE' ? `${new StudentModel(toggling).fullName} will be hidden from active lists. The record is kept for audit and reprints.` : `${new StudentModel(toggling).fullName} will become active again.`}
          confirmLabel={toggling.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
          danger={toggling.status === 'ACTIVE'}
          loading={busy}
          onConfirm={() => void confirmToggle()}
          onCancel={() => setToggling(null)}
        />
      )}
    </>
  );
}
