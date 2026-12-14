import { useState, type FormEvent } from 'react';
import { Pencil, Plus, UserCog } from 'lucide-react';
import { api } from '../../core/api';
import { ApiError } from '../../core/http/ApiError';
import { useAsync } from '../../hooks/useAsync';
import { useToast } from '../../hooks/useToast';
import type { ManagedUser, SchoolSummary } from '../../types/api';
import { ActiveBadge, Alert, Avatar, Badge, Button, Card, CheckboxField, EmptyState, Modal, PageHeader, SelectField, TableSkeleton, TextField } from '../../components/ui';

interface UserFormProps {
  user: ManagedUser | null;
  schools: SchoolSummary[];
  onClose: () => void;
  onSaved: () => void;
}

function UserFormModal({ user, schools, onClose, onSaved }: UserFormProps) {
  const toast = useToast();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<ManagedUser['role']>(user?.role ?? 'SCHOOL_ADMIN');
  const [isActive, setIsActive] = useState(user?.isActive ?? true);
  const [schoolIds, setSchoolIds] = useState<string[]>(user?.schools.map((s) => s.id) ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleSchool = (id: string) => setSchoolIds((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (user) {
        await api.users.update(user.id, { name, role, isActive, schoolIds, ...(password ? { password } : {}) });
      } else {
        await api.users.create({ name, email, password, role, isActive, schoolIds });
      }
      toast.success(user ? 'Admin updated' : 'Admin created');
      onSaved();
    } catch (err) {
      setError(ApiError.messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={user ? 'Edit admin' : 'Add admin'}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="user-form" loading={busy}>Save</Button>
        </>
      }
    >
      <form id="user-form" className="form-grid" onSubmit={submit}>
        {error && <div className="full"><Alert tone="danger">{error}</Alert></div>}
        <TextField label="Full name" required value={name} onChange={(e) => setName(e.target.value)} />
        <TextField label="Email" type="email" required disabled={Boolean(user)} value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField label={user ? 'New password' : 'Password'} type="password" autoComplete="new-password" required={!user} minLength={8} hint={user ? 'Leave blank to keep the current password' : 'At least 8 characters'} value={password} onChange={(e) => setPassword(e.target.value)} />
        <SelectField label="Role" value={role} onChange={(e) => setRole(e.target.value as ManagedUser['role'])} options={[{ value: 'SCHOOL_ADMIN', label: 'School admin' }, { value: 'MAIN_ADMIN', label: 'Main admin' }]} />
        {role === 'SCHOOL_ADMIN' && (
          <fieldset className="full" style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12 }}>
            <legend className="field-label" style={{ padding: '0 6px' }}>Assigned schools</legend>
            <div className="grid cols-2" style={{ gap: 8 }}>
              {schools.map((s) => (
                <CheckboxField key={s.id} label={s.name} checked={schoolIds.includes(s.id)} onChange={() => toggleSchool(s.id)} />
              ))}
            </div>
          </fieldset>
        )}
        <div className="full"><CheckboxField label="Account is active" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /></div>
      </form>
    </Modal>
  );
}

export default function SchoolAdminsPage() {
  const { data, loading, error, reload } = useAsync(async () => {
    const [users, schools] = await Promise.all([api.users.list(), api.schools.list()]);
    return { users, schools };
  }, []);
  const [editing, setEditing] = useState<ManagedUser | 'new' | null>(null);

  return (
    <>
      <PageHeader
        title="School admins"
        description="Assign each admin to the schools they may manage."
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>Add admin</Button>}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      <Card>
        {loading ? (
          <TableSkeleton />
        ) : !data?.users.length ? (
          <EmptyState icon={<UserCog size={24} />} title="No admins yet" />
        ) : (
          <div className="table-wrap">
            <table className="table stack-sm">
              <thead><tr><th>Admin</th><th>Role</th><th>Schools</th><th>Status</th><th /></tr></thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className="cell-user">
                        <Avatar name={u.name} />
                        <div><strong>{u.name}</strong><div className="faint" style={{ fontSize: 12 }}>{u.email}</div></div>
                      </div>
                    </td>
                    <td data-label="Role"><Badge tone={u.role === 'MAIN_ADMIN' ? 'brand' : 'neutral'}>{u.role === 'MAIN_ADMIN' ? 'Main admin' : 'School admin'}</Badge></td>
                    <td data-label="Schools">
                      {u.role === 'MAIN_ADMIN' ? <span className="faint">All schools</span> : u.schools.length === 0 ? <span className="faint">None assigned</span> : (
                        <div className="row" style={{ gap: 6 }}>{u.schools.map((s) => <Badge key={s.id}>{s.code}</Badge>)}</div>
                      )}
                    </td>
                    <td data-label="Status"><ActiveBadge active={u.isActive} /></td>
                    <td className="actions" style={{ textAlign: 'right' }}><Button size="sm" aria-label={`Edit ${u.name}`} icon={<Pencil size={14} />} onClick={() => setEditing(u)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editing && data && (
        <UserFormModal user={editing === 'new' ? null : editing} schools={data.schools} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(true); }} />
      )}
    </>
  );
}
