import { useCallback, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Copy, Eye, Palette, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../core/api';
import { ApiError } from '../../core/http/ApiError';
import { useAsync } from '../../hooks/useAsync';
import { useAuth, useSchoolScope } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import type { CardTemplate } from '../../types/api';
import { Alert, Badge, Button, Card, CardBody, ConfirmDialog, DropZone, EmptyState, Modal, PageHeader, SelectField, TableSkeleton, TextField } from '../../components/ui';
import { CardPreview } from './components/CardPreview';
import { TemplateViewModal } from './components/TemplateViewModal';
import { cardSizeForImage, toImageLayout } from './imageLayout';

function NewTemplateModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { isMainAdmin, schools, activeSchoolId } = useSchoolScope();
  const [name, setName] = useState('');
  const [orientation, setOrientation] = useState<CardTemplate['orientation']>('PORTRAIT');
  const [target, setTarget] = useState(activeSchoolId); // '' = platform-wide (main admin only)
  const [front, setFront] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const size = front ? await cardSizeForImage(front) : { orientation };
      const t = await api.templates.create({ name, ...size, schoolId: target || null });
      if (front) {
        try {
          await api.templates.update(t.id, { configJson: toImageLayout(t.configJson) });
          await api.templates.uploadBackgrounds(t.id, { front });
        } catch (err) {
          await api.templates.remove(t.id).catch(() => undefined); // don't leave a half-made template
          throw err;
        }
      }
      toast.success('Design created');
      navigate(`/templates/${t.id}`);
    } catch (err) {
      setError(ApiError.messageOf(err));
      setBusy(false);
    }
  };

  return (
    <Modal title="New card design" size="sm" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="tpl-form" loading={busy}>Create &amp; design</Button></>}>
      <form id="tpl-form" className="stack" onSubmit={submit}>
        {error && <Alert tone="danger">{error}</Alert>}
        <TextField label="Design name" required value={name} onChange={(e) => setName(e.target.value)} />
        <DropZone title="Your card design (optional)" accept="image/png,image/jpeg" file={front} onFile={setFront} hint="Full card image, PNG or JPG up to 5 MB. You then place the photo and details on it." />
        {!front && <SelectField label="Orientation" value={orientation} onChange={(e) => setOrientation(e.target.value as CardTemplate['orientation'])} options={[{ value: 'PORTRAIT', label: 'Portrait (57 × 87 mm)' }, { value: 'LANDSCAPE', label: 'Landscape (87 × 57 mm)' }]} />}
        {isMainAdmin && (
          <SelectField label="Available to" value={target} onChange={(e) => setTarget(e.target.value)} hint="An “All schools” design can be chosen by every school." options={[{ value: '', label: 'All schools' }, ...schools.map((s) => ({ value: s.id, label: s.name }))]} />
        )}
      </form>
    </Modal>
  );
}

export default function TemplatesPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isMainAdmin, schools, activeSchoolId, activeSchool } = useSchoolScope();
  const { data: templates, loading, error, reload } = useAsync(() => api.templates.list(activeSchoolId || undefined), [activeSchoolId]);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [deleting, setDeleting] = useState<CardTemplate | null>(null);

  const remove = async () => {
    if (!deleting) return;
    setBusyId(deleting.id);
    try {
      const { archived } = await api.templates.remove(deleting.id);
      toast.success(archived ? 'Design removed (kept in past print history)' : 'Design deleted');
      setDeleting(null);
      void reload(true);
    } catch (err) {
      toast.error(ApiError.messageOf(err));
    } finally {
      setBusyId(null);
    }
  };

  const [viewing, setViewing] = useState<CardTemplate | null>(null);
  // stable reference: Modal re-runs its focus effect whenever onClose changes
  const closeView = useCallback(() => setViewing(null), []);

  const previewSchool = (t: CardTemplate) => schools.find((s) => s.id === t.schoolId) ?? activeSchool ?? schools[0];
  // a vendor changes only designs they made; the main admin's designs are view and copy only
  const canEdit = (t: CardTemplate) => isMainAdmin || (Boolean(t.schoolId) && t.createdById === user?.id);

  const clone = async (t: CardTemplate) => {
    setBusyId(t.id);
    try {
      const copy = await api.templates.clone(t.id, { schoolId: activeSchoolId || user?.schools[0]?.id, name: `${t.name} (copy)` });
      toast.success('Copy created');
      navigate(`/templates/${copy.id}`);
    } catch (err) {
      toast.error(ApiError.messageOf(err));
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Card designs"
        description="How each school's card looks."
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>New design</Button>}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && !templates ? (
        <Card><TableSkeleton /></Card>
      ) : !templates?.length ? (
        <Card><EmptyState icon={<Palette size={24} />} title="No card designs yet" description="Add a design to decide how the card looks." action={<Button variant="primary" onClick={() => setCreating(true)}>New design</Button>} /></Card>
      ) : (
        <div className="grid cols-3" style={{ alignItems: 'stretch' }}>
          {templates.map((t) => {
            const school = previewSchool(t);
            return (
              <Card key={t.id}>
                <div style={{ background: 'var(--surface-2)', padding: 14, display: 'flex', justifyContent: 'center', overflow: 'hidden', borderBottom: '1px solid var(--border)', height: 220 }}>
                  {school && <div style={{ transform: 'scale(.9)', transformOrigin: 'top center' }}><CardPreview template={t} school={school} scale={2.4} zoomable={false} /></div>}
                </div>
                <CardBody className="stack" >
                  <div className="row between">
                    <strong>{t.name}</strong>
                    <div className="row" style={{ gap: 6 }}>
                      {t.isDefault && <Badge tone="brand">Default</Badge>}
                      {!t.isActive && <Badge>Inactive</Badge>}
                    </div>
                  </div>
                  <span className="faint" style={{ fontSize: 12.5 }}>
                    {t.schoolId ? t.school?.name : 'All schools'}
                  </span>
                  <div className="row">
                    <Button size="sm" icon={<Eye size={14} />} disabled={!school} onClick={() => setViewing(t)}>View</Button>
                    {canEdit(t) && <Link className="btn btn-sm" to={`/templates/${t.id}`}><Pencil size={14} /> Edit</Link>}
                    <Button size="sm" title={canEdit(t) ? 'Make a copy' : 'Customise a copy'} aria-label={`Copy ${t.name}`} icon={<Copy size={14} />} loading={busyId === t.id} onClick={() => void clone(t)} />
                    {canEdit(t) && <Button size="sm" className="btn-soft-danger" title="Delete" aria-label={`Delete ${t.name}`} icon={<Trash2 size={14} />} onClick={() => setDeleting(t)} />}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
      {viewing && previewSchool(viewing) && <TemplateViewModal template={viewing} school={previewSchool(viewing)!} onClose={closeView} />}
      {deleting && (
        <ConfirmDialog
          title="Delete design?"
          message={`“${deleting.name}” will no longer be available for new cards. PDFs already generated stay downloadable.`}
          confirmLabel="Delete"
          danger
          loading={busyId === deleting.id}
          onConfirm={() => void remove()}
          onCancel={() => setDeleting(null)}
        />
      )}
      {creating && <NewTemplateModal onClose={() => setCreating(false)} />}
    </>
  );
}
