import { Link } from 'react-router-dom';
import { ChevronRight, Download, FileSpreadsheet, GraduationCap, IdCard, Palette, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { api } from '../../core/api';
import { useAsync } from '../../hooks/useAsync';
import { useAuth, useSchoolScope } from '../../hooks/useAuth';
import { SchoolStudentsList } from '../schools/SchoolStudentsList';
import { formatDateTime } from '../../models/format';
import { Alert, Card, CardHeader, EmptyState, LinkButton, PageHeader, StatusBadge, TableSkeleton } from '../../components/ui';

interface ActionProps {
  to: string;
  state?: object;
  icon: ReactNode;
  title: string;
  text: string;
  step?: number;
}

/** One big, plain choice of what to do next. */
function Action({ to, state, icon, title, text, step }: ActionProps) {
  return (
    <Link className="action-tile" to={to} state={state}>
      <span className="stat-icon">{icon}</span>
      <span className="grow">
        <strong>{step ? `${step}. ` : ''}{title}</strong>
        <span className="muted">{text}</span>
      </span>
      <ChevronRight size={18} className="faint" />
    </Link>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { isMainAdmin, isVendor, activeSchoolId, activeSchool } = useSchoolScope();

  const { data, loading, error } = useAsync(async () => {
    const schoolId = activeSchoolId || undefined;
    const [schools, recent] = await Promise.all([
      api.schools.list(),
      isMainAdmin
        ? api.generation.list(schoolId).then((prints) => ({ prints, imports: [] }))
        : schoolId
          ? api.imports.list(schoolId).then((imports) => ({ prints: [], imports }))
          : Promise.resolve({ prints: [], imports: [] }), // no school yet (a new vendor)
    ]);
    return { schools, ...recent };
  }, [activeSchoolId]);

  const scoped = data?.schools.filter((s) => !activeSchoolId || s.id === activeSchoolId) ?? [];
  const students = scoped.reduce((n, s) => n + (s.activeStudentCount ?? s._count?.students ?? 0), 0);
  const studentCount = loading ? 'Loading…' : `${students.toLocaleString()} student${students === 1 ? '' : 's'} so far`;

  return (
    <>
      <PageHeader title={isMainAdmin ? 'Admin dashboard' : isVendor ? 'Vendor dashboard' : 'School dashboard'} description={`Hello, ${user?.name.split(' ')[0] ?? ''}${activeSchool ? ` · ${activeSchool.name}` : ''}`} />

      {error && <Alert tone="danger">{error}</Alert>}
      {isVendor && !loading && !error && data?.schools.length === 0 && (
        <div style={{ marginBottom: 20 }}><Alert tone="info">Welcome! Start by <Link to="/schools">registering your first school</Link>. You can then add its students.</Alert></div>
      )}

      <div className="grid cols-3" style={{ marginBottom: 20 }}>
        {isMainAdmin ? (
          <>
            <Action step={1} to="/students" icon={<GraduationCap size={20} />} title="Add students" text={studentCount} />
            <Action step={2} to="/templates" icon={<Palette size={20} />} title="Check card design" text="Upload or adjust a school's card" />
            <Action step={3} to="/cards" icon={<IdCard size={20} />} title="Print cards" text="Make the print file" />
          </>
        ) : (
          <>
            <Action to="/students" state={{ openAdd: true }} icon={<UserPlus size={20} />} title="Add a student" text="Fill in details and take a photo" />
            <Action to="/students" state={{ openImport: true }} icon={<FileSpreadsheet size={20} />} title="Upload Excel sheet" text="Add a whole class at once" />
            <Action to="/students" icon={<GraduationCap size={20} />} title="See students" text={studentCount} />
          </>
        )}
      </div>

      {isMainAdmin && !activeSchoolId && (
        <div style={{ marginBottom: 20 }}>
          <SchoolStudentsList schools={data?.schools ?? null} />
        </div>
      )}

      {isMainAdmin ? (
        <Card>
          <CardHeader title="Recent print files" actions={<Link to="/cards" state={{ tab: 'history' }}>See all</Link>} />
          {loading ? (
            <TableSkeleton rows={3} cols={3} />
          ) : !data?.prints.length ? (
            <EmptyState icon={<IdCard size={22} />} title="Nothing printed yet" description="Files you create under Print cards appear here." />
          ) : (
            <ul className="list">
              {data.prints.slice(0, 5).map((j) => (
                <li key={j.id}>
                  <span className="grow">
                    <strong>{j.school?.name}</strong>
                    <span className="faint">{j.totalCards} card{j.totalCards === 1 ? '' : 's'} · {formatDateTime(j.createdAt)}</span>
                  </span>
                  {j.status === 'COMPLETED'
                    ? <LinkButton size="sm" href={api.generation.downloadUrl(j.id)} icon={<Download size={14} />} download>Download</LinkButton>
                    : <StatusBadge status={j.status} />}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : (
        <Card>
          <CardHeader title="Recent Excel uploads" />
          {loading ? (
            <TableSkeleton rows={3} cols={3} />
          ) : !data?.imports.length ? (
            <EmptyState icon={<FileSpreadsheet size={22} />} title="No uploads yet" description="Upload an Excel sheet to add many students at once." />
          ) : (
            <ul className="list">
              {data.imports.slice(0, 5).map((j) => (
                <li key={j.id}>
                  <span className="grow">
                    <strong>{j.originalFile?.originalName ?? 'Upload'}</strong>
                    <span className="faint">{j.successCount} added · {j.skippedCount} skipped · {j.errorCount} errors · {formatDateTime(j.createdAt)}</span>
                  </span>
                  <StatusBadge status={j.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}
