import { useState } from 'react';
import { ArrowLeft, Building2, ChevronRight, Store, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../core/http/ApiError';
import { useToast } from '../../hooks/useToast';
import type { VendorOverview } from '../../types/api';
import { api } from '../../core/api';
import { useAsync } from '../../hooks/useAsync';
import { formatDate } from '../../models/format';
import { ActiveBadge, Alert, Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, PageHeader, TableSkeleton } from '../../components/ui';

/** Main admin overview: all vendors; click one to see the schools they registered. */
export default function VendorsPage() {
  const { vendorId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: vendors, loading, error, reload } = useAsync(() => api.users.vendors(), []);
  const [deleting, setDeleting] = useState<VendorOverview | null>(null);
  const [busy, setBusy] = useState(false);
  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.users.remove(deleting.id);
      toast.success(`${deleting.name} deleted`);
      setDeleting(null);
      if (vendorId) navigate('/vendors');
      void reload(true);
    } catch (err) {
      toast.error(ApiError.messageOf(err));
    } finally {
      setBusy(false);
    }
  };
  const confirm = deleting && (
    <ConfirmDialog
      title="Delete vendor?"
      message={`${deleting.name} (${deleting.email}) will be removed and can no longer sign in. The ${deleting.schools.length} school${deleting.schools.length === 1 ? '' : 's'} they registered stay in the system. This cannot be undone.`}
      confirmLabel="Delete"
      danger
      loading={busy}
      onConfirm={() => void confirmDelete()}
      onCancel={() => setDeleting(null)}
    />
  );
  const vendor = vendorId ? vendors?.find((v) => v.id === vendorId) : undefined;

  if (vendorId) {
    return (
      <>
        <PageHeader
          title={vendor?.name ?? 'Vendor'}
          description={vendor ? `${vendor.email} · ${vendor.schools.length} school${vendor.schools.length === 1 ? '' : 's'} registered` : undefined}
          actions={<>{vendor && <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => setDeleting(vendor)}>Delete vendor</Button>}<Link className="btn" to="/vendors"><ArrowLeft size={16} /> All vendors</Link></>}
        />
        {error && <Alert tone="danger">{error}</Alert>}
        <Card>
          {loading ? (
            <TableSkeleton />
          ) : !vendor ? (
            <EmptyState icon={<Store size={24} />} title="Vendor not found" action={<Link className="btn" to="/vendors">Back to vendors</Link>} />
          ) : vendor.schools.length === 0 ? (
            <EmptyState icon={<Building2 size={24} />} title="No schools yet" description="This vendor has not registered a school." />
          ) : (
            <div className="table-wrap">
              <table className="table stack-sm">
                <thead><tr><th>School</th><th>Code</th><th className="num">Students</th><th>Added</th><th>Status</th></tr></thead>
                <tbody>
                  {vendor.schools.map((s) => (
                    <tr key={s.id}>
                      <td><span className="cell-user"><Building2 size={16} /> <strong>{s.name}</strong></span></td>
                      <td className="mono" data-label="Code">{s.code}</td>
                      <td className="num" data-label="Students">{s.studentCount.toLocaleString()}</td>
                      <td className="muted" data-label="Added">{formatDate(s.createdAt)}</td>
                      <td data-label="Status"><ActiveBadge active={s.isActive} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        {confirm}
      </>
    );
  }

  return (
    <>
      <PageHeader title="Vendors" description="Select a vendor to see the schools they registered." />
      {error && <Alert tone="danger">{error}</Alert>}
      <Card>
        {loading ? (
          <TableSkeleton />
        ) : !vendors?.length ? (
          <EmptyState icon={<Store size={24} />} title="No vendors yet" description="Add a vendor from the Users page. Schools they register will appear here." />
        ) : (
          <div className="table-wrap">
            <table className="table stack-sm">
              <thead><tr><th>Vendor</th><th className="num">Schools</th><th className="num">Students</th><th>Status</th><th /></tr></thead>
              <tbody>
                {vendors.map((v) => (
                  <tr key={v.id} className="clickable" style={{ cursor: 'pointer' }} tabIndex={0} onClick={() => navigate(`/vendors/${v.id}`)} onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/vendors/${v.id}`); }}>
                    <td>
                      <div className="cell-user">
                        <Avatar name={v.name} />
                        <div><strong>{v.name}</strong><div className="faint" style={{ fontSize: 12 }}>{v.email}</div></div>
                      </div>
                    </td>
                    <td className="num" data-label="Schools"><Badge tone="brand">{v.schools.length}</Badge></td>
                    <td className="num" data-label="Students">{v.schools.reduce((n, s) => n + s.studentCount, 0).toLocaleString()}</td>
                    <td data-label="Status"><ActiveBadge active={v.isActive} /></td>
                    <td className="actions"><div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}><Link className="btn btn-sm" to={`/vendors/${v.id}`} onClick={(e) => e.stopPropagation()}>View schools <ChevronRight size={14} /></Link><Button size="sm" className="btn-soft-danger" title="Delete" aria-label={`Delete ${v.name}`} icon={<Trash2 size={14} />} onClick={(e) => { e.stopPropagation(); setDeleting(v); }} /></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {confirm}
    </>
  );
}
