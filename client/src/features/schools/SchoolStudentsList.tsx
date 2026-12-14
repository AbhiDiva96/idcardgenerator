import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, ChevronRight, Search } from 'lucide-react';
import type { SchoolSummary } from '../../types/api';
import { ActiveBadge, Card, CardHeader, EmptyState, TableSkeleton } from '../../components/ui';

interface Props {
  schools: SchoolSummary[] | null; // null while loading
  title?: string;
}

/** Schools with their student counts; each opens that school's students. */
export function SchoolStudentsList({ schools, title = 'Schools' }: Props) {
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
  const q = search.trim().toLowerCase();
  const rows = (schools ?? []).filter((s) => `${s.name} ${s.code}`.toLowerCase().includes(q));

  return (
    <Card>
      <CardHeader title={title} subtitle="Choose a school to see its students" />
      <div className="toolbar">
        <div className="search">
          <Search size={16} />
          <input className="input" type="search" placeholder="Search school name or code" aria-label="Search schools" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>
      {!schools ? (
        <TableSkeleton rows={5} cols={4} />
      ) : rows.length === 0 ? (
        <EmptyState icon={<Building2 size={24} />} title={q ? 'No school matches' : 'No schools yet'} description={q ? 'Try another name or code.' : 'Add a school under Schools first.'} />
      ) : (
        <div className="table-wrap">
          <table className="table stack-sm">
            <thead><tr><th>School</th><th>Code</th><th>Active students</th><th>Status</th><th /></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/students?school=${s.id}`)}>
                  <td><Link to={`/students?school=${s.id}`} onClick={(e) => e.stopPropagation()}><strong>{s.name}</strong></Link></td>
                  <td className="mono" data-label="Code">{s.code}</td>
                  <td data-label="Active students">{s.activeStudentCount ?? s._count?.students ?? 0}</td>
                  <td data-label="Status"><ActiveBadge active={s.isActive} /></td>
                  <td className="chevron" style={{ textAlign: 'right' }}>
                    <ChevronRight size={18} className="faint" aria-hidden />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
