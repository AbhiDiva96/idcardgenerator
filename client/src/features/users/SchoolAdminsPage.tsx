import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2, UserCog } from 'lucide-react';
import { api } from '../../core/api';
import { ApiError } from '../../core/http/ApiError';
import { useAsync } from '../../hooks/useAsync';
import { useToast } from '../../hooks/useToast';
import { useAuth, useSchoolScope } from '../../hooks/useAuth';
import type { ManagedUser, SchoolSummary } from '../../types/api';
import { ActiveBadge, Alert, Avatar, Badge, Button, Card, CheckboxField, ConfirmDialog, EmptyState, Modal, PageHeader, PasswordField, SelectField, TableSkeleton, TextField } from '../../components/ui';

interface UserFormProps {
  user: ManagedUser | null;
  schools: SchoolSummary[];
  onClose: () => void;
  onSaved: () => void;
}

const roleOptions = (vendor: boolean) => vendor ? [{ value: 'SCHOOL_ADMIN', label: 'School admin' }] : [{ value: 'SCHOOL_ADMIN', label: 'School admin' }, { value: 'VENDOR', label: 'Vendor (registers schools & students, no downloads)' }, { value: 'MAIN_ADMIN', label: 'Main admin' }];

function UserFormModal({ user, schools, defaultRole = 'SCHOOL_ADMIN', onClose, onSaved }: UserFormProps & { defaultRole?: ManagedUser['role'] }) {
  const toast = useToast();
  const { isVendor: isVendorUser } = useSchoolScope();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<ManagedUser['role']>(user?.role ?? defaultRole);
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
      title={user ? 'Edit user' : role === 'VENDOR' ? 'Add vendor' : 'Add user'}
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
        <PasswordField label={user ? 'New password' : 'Password'} autoComplete="new-password" required={!user} minLength={8} hint={user ? 'Leave blank to keep the current password' : 'At least 8 characters'} value={password} onChange={(e) => setPassword(e.target.value)} />
        <SelectField label="Role" value={role} onChange={(e) => setRole(e.target.value as ManagedUser['role'])} options={roleOptions(isVendorUser)} disabled={isVendorUser} />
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
  const { isVendor } = useSchoolScope();
  const [editing, setEditing] = useState<ManagedUser | 'new' | 'vendor' | null>(null);
  const toast = useToast();
  const { user: me } = useAuth();
  const [deleting, setDeleting] = useState<ManagedUser | null>(null);
  const [busy, setBusy] = useState(false);
  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.users.remove(deleting.id);
      toast.success(`${deleting.name} deleted`);
      setDeleting(null);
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
        title="Users"
        description={isVendor ? 'School admins you create can sign in and manage students for the schools you give them.' : 'Assign each school admin to their schools. Vendors register their own schools and students, with no downloads.'}
        actions={<>{!isVendor && <Button icon={<Plus size={16} />} onClick={() => setEditing('vendor')}>Add vendor</Button>}<Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>Add admin</Button></>}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      <Card>
        {loading ? (
          <TableSkeleton />
        ) : !data?.users.length ? (
          <EmptyState icon={<UserCog size={24} />} title="No users yet" />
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
                    <td data-label="Role"><Badge tone={u.role === 'MAIN_ADMIN' ? 'brand' : 'neutral'}>{u.role === 'MAIN_ADMIN' ? 'Main admin' : u.role === 'VENDOR' ? 'Vendor' : 'School admin'}</Badge></td>
                    <td data-label="Schools">
                      {u.role === 'MAIN_ADMIN' ? <span className="faint">All schools</span> : u.role === 'VENDOR' ? <span className="faint">Schools they register</span> : u.schools.length === 0 ? <span className="faint">None assigned</span> : (
                        <div className="row" style={{ gap: 6 }}>{u.schools.map((s) => <Badge key={s.id}>{s.code}</Badge>)}</div>
                      )}
                    </td>
                    <td data-label="Status"><ActiveBadge active={u.isActive} /></td>
                    <td className="actions" style={{ textAlign: 'right' }}>
                      <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                        <Button size="sm" aria-label={`Edit ${u.name}`} icon={<Pencil size={14} />} onClick={() => setEditing(u)} />
                        {!isVendor && u.role !== 'MAIN_ADMIN' && u.id !== me?.id && <Button size="sm" className="btn-soft-danger" title="Delete" aria-label={`Delete ${u.name}`} icon={<Trash2 size={14} />} onClick={() => setDeleting(u)} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.role === 'VENDOR' ? 'vendor' : 'school admin'}?`}
          message={`${deleting.name} (${deleting.email}) will be removed and can no longer sign in. ${deleting.role === 'VENDOR' ? 'The schools they registered stay in the system.' : 'Their schools and students are not affected.'} This cannot be undone.`}
          confirmLabel="Delete"
          danger
          loading={busy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleting(null)}
        />
      )}
      {editing && data && (
        <UserFormModal user={editing === 'new' || editing === 'vendor' ? null : editing} defaultRole={editing === 'vendor' ? 'VENDOR' : undefined} schools={data.schools} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(true); }} />
      )}
    </>
  );
}
