import { useState } from 'react';
import { Building2, Download, Pencil, Plus, Power } from 'lucide-react';
import { api } from '../../core/api';
import { ApiError } from '../../core/http/ApiError';
import { useAsync } from '../../hooks/useAsync';
import { useToast } from '../../hooks/useToast';
import type { SchoolSummary } from '../../types/api';
import { ActiveBadge, Alert, Avatar, Button, Card, ConfirmDialog, EmptyState, LinkButton, PageHeader, TableSkeleton } from '../../components/ui';
import { SchoolFormModal } from './SchoolFormModal';

export default function SchoolsPage() {
  const toast = useToast();
  const { data: schools, loading, error, reload } = useAsync(() => api.schools.list(), []);
  const [editing, setEditing] = useState<SchoolSummary | 'new' | null>(null);
  const [toggling, setToggling] = useState<SchoolSummary | null>(null);
  const [busy, setBusy] = useState(false);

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

  return (
    <>
      <PageHeader
        title="Schools"
        description="Each school is an isolated tenant with its own students, templates and admins."
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>Add school</Button>}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      <Card>
        {loading ? (
          <TableSkeleton />
        ) : !schools?.length ? (
          <EmptyState icon={<Building2 size={24} />} title="No schools yet" description="Create the first school to start adding students." action={<Button variant="primary" onClick={() => setEditing('new')}>Add school</Button>} />
        ) : (
          <div className="table-wrap">
            <table className="table stack-sm">
              <thead>
                <tr><th>School</th><th>Code</th><th>Contact</th><th className="num">Students</th><th className="num">Card designs</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {schools.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="cell-user">
                        <Avatar name={s.name} square src={s.logoFileId ? api.fileUrl(s.logoFileId) : null} />
                        <div>
                          <strong>{s.name}</strong>
                          <div className="faint" style={{ fontSize: 12 }}>{s.principalName ?? '—'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="mono" data-label="Code">{s.code}</td>
                    <td className="muted" data-label="Contact">{s.phone ?? s.email ?? '—'}</td>
                    <td className="num" data-label="Students">{(s.activeStudentCount ?? s._count?.students ?? 0).toLocaleString()}</td>
                    <td className="num" data-label="Card designs">{s._count?.cardTemplates ?? 0}</td>
                    <td data-label="Status"><ActiveBadge active={s.isActive} /></td>
                    <td className="actions">
                      <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                        <LinkButton size="sm" href={api.schools.exportStudentsUrl(s.id)} icon={<Download size={14} />} download>Export</LinkButton>
                        <Button size="sm" aria-label={`Edit ${s.name}`} icon={<Pencil size={14} />} onClick={() => setEditing(s)} />
                        <Button size="sm" aria-label={s.isActive ? `Deactivate ${s.name}` : `Activate ${s.name}`} icon={<Power size={14} />} onClick={() => setToggling(s)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editing && (
        <SchoolFormModal school={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(true); }} />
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
