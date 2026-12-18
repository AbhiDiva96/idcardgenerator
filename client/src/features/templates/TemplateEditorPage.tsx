import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Image as ImageIcon, Save } from 'lucide-react';
import { api } from '../../core/api';
import { ApiError } from '../../core/http/ApiError';
import { useAsync } from '../../hooks/useAsync';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { StudentModel } from '../../models/StudentModel';
import type { CardTemplate, CardTemplateConfig } from '../../types/api';
import { Alert, Button, Card, CardBody, CardHeader, CheckboxField, DropZone, EmptyState, PageHeader } from '../../components/ui';
import { CardPreview } from './components/CardPreview';
import { cardSizeMm, toImageLayout } from './imageLayout';
import { BasicsSection, FrontFieldsSection, HeaderSection, PhotoSection, StyleSection, type ConfigEditor } from './components/ConfigSections';

type Meta = Pick<CardTemplate, 'name' | 'description' | 'orientation' | 'widthMm' | 'heightMm'>;

type EditorProps = { template: CardTemplate; onSaved: (t: CardTemplate) => void };

function TemplateEditor({ template, onSaved }: EditorProps) {
  const toast = useToast();
  const { user } = useAuth();
  const isMain = user?.role === 'MAIN_ADMIN';

  // Form state is initialised from props; the parent re-mounts this component (via key) for a different template.
  const [meta, setMeta] = useState<Meta>({ name: template.name, description: template.description, orientation: template.orientation, widthMm: template.widthMm, heightMm: template.heightMm });
  const [config, setConfig] = useState<CardTemplateConfig>(() => structuredClone(template.configJson));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [front, setFront] = useState<File | null>(null);

  const schoolId = template.schoolId ?? user?.schools[0]?.id ?? '';
  const school = user?.schools.find((s) => s.id === schoolId) ?? user?.schools[0];
  const { data: students } = useAsync(() => (schoolId ? api.students.list({ schoolId, pageSize: 50, status: 'ACTIVE' }) : Promise.resolve(null)), [schoolId]);

  const readOnly = !isMain && (!template.schoolId || template.createdById !== user?.id);
  const edit: ConfigEditor = (mutate) => {
    setConfig((c) => { const next = structuredClone(c); mutate(next); return next; });
    setDirty(true);
  };
  const editMeta = (patch: Partial<Meta>) => { setMeta((m) => ({ ...m, ...patch, ...(patch.orientation && cardSizeMm(patch.orientation)) })); setDirty(true); };

  const save = async () => {
    setSaving(true);
    try {
      let saved = await api.templates.update(template.id, { ...meta, description: meta.description || null, configJson: config });
      if (front) {
        saved = await api.templates.uploadBackgrounds(template.id, { front });
        setFront(null);
      }
      setDirty(false);
      onSaved({ ...template, ...saved });
      toast.success('Template saved');
    } catch (err) {
      toast.error(ApiError.messageOf(err));
    } finally {
      setSaving(false);
    }
  };

  const live: CardTemplate = { ...template, ...meta, configJson: config };
  const fontSchool = template.schoolId ?? undefined;
  const { data: fontList, reload: reloadFonts } = useAsync(() => api.fonts.list(fontSchool), [fontSchool]);
  const fonts = fontList ?? [];
  const uploadFont = async (file: File | null) => {
    if (!file) return;
    try {
      const font = await api.fonts.upload(file, template.schoolId);
      toast.success(`Font “${font.name}” added. Pick it from any font list.`);
      void reloadFonts(true);
    } catch (err) {
      toast.error(ApiError.messageOf(err));
    }
  };
  const resizePhoto = (widthMm: number, heightMm: number) => edit((c) => { c.photo.widthMm = widthMm; c.photo.heightMm = heightMm; });
  const chosen = students?.students.find((s) => s.id === studentId);
  const isImage = config.layout === 'IMAGE';
  const move = (id: string, xPct: number, yPct: number) =>
    edit((c) => {
      if (id.startsWith('label:')) {
        const f = c.frontFields.find((x) => x.key === id.slice(6));
        if (f) { f.labelXPct = xPct; f.labelYPct = yPct; }
        return;
      }
      const target = id === 'photo' ? c.photo : c.frontFields.find((f) => f.key === id);
      if (target) { target.xPct = xPct; target.yPct = yPct; }
    });
  const resizeField = (key: string, wPct: number, hPct: number) => edit((c) => { const f = c.frontFields.find((x) => x.key === key); if (f) { f.wPct = wPct; f.hPct = hPct; } });
  const setImageLayout = (on: boolean) => {
    setConfig((c) => (on ? toImageLayout(c) : { ...c, layout: 'STANDARD' }));
    setDirty(true);
  };

  return (
    <>
      <PageHeader
        title={meta.name || 'Template'}
        description={template.schoolId ? `${template.school?.name} · version ${template.version}` : `Platform template · version ${template.version}`}
        actions={<>
          <Link className="btn" to="/templates"><ArrowLeft size={16} /> Designs</Link>
          {!readOnly && <Button variant="primary" icon={<Save size={16} />} loading={saving} disabled={!dirty && !front} onClick={() => void save()}>Save changes</Button>}
        </>}
      />
      {readOnly && <div style={{ marginBottom: 16 }}><Alert tone="info">This design was made by the main admin, so you can view it but not change it. Go back and choose “Customise copy” to make your own version.</Alert></div>}

      <div className="editor">
        <fieldset disabled={readOnly} className="stack" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <BasicsSection meta={meta} onMeta={editMeta} disabled={readOnly} />
          <Card>
            <CardHeader title="My own card design" subtitle="Use your uploaded image as the whole card. Only the photo and details are added on top." />
            <CardBody className="stack">
              <CheckboxField label="The background image is the complete card design" checked={isImage} onChange={(e) => setImageLayout(e.target.checked)} />
              {isImage && (
                <>
                  {!template.frontBackgroundFileId && <Alert tone="warning">Upload a front image below and save.</Alert>}
                  <CheckboxField label="Print labels such as “Name:” (leave off if your design already has them)" checked={Boolean(config.showFieldLabels)} onChange={(e) => edit((c) => { c.showFieldLabels = e.target.checked; })} />
                </>
              )}
            </CardBody>
          </Card>
          <StyleSection cfg={config} edit={edit} fonts={fonts} />
          {isMain && <DropZone title="Add your own font (for example one you use in CorelDRAW)" accept=".ttf,.otf,.woff,.woff2" file={null} onFile={(f) => void uploadFont(f)} hint="TTF, OTF, WOFF or WOFF2, up to 5 MB. Upload only fonts you are licensed to use." />}
          {!isImage && <HeaderSection cfg={config} edit={edit} />}
          <PhotoSection cfg={config} edit={edit} />
          <FrontFieldsSection cfg={config} edit={edit} fonts={fonts} />
          <Card>
            <CardHeader title="Background image" subtitle="Optional. PNG/JPG up to 5 MB, sized to the card." />
            <CardBody className="stack">
              <DropZone title={template.frontBackgroundFileId ? 'Image (uploaded)' : 'Image'} accept="image/png,image/jpeg" file={front} onFile={setFront} cropAspect={meta.widthMm / meta.heightMm} currentUrl={template.frontBackgroundFileId ? api.fileUrl(template.frontBackgroundFileId) : null} hint="PNG or JPG, up to 5 MB" />
            </CardBody>
          </Card>
        </fieldset>

        <div className="editor-preview stack">
          <Card>
            <CardHeader title="Live preview" actions={students?.students.length ? (
              <select className="select" style={{ width: 'auto' }} aria-label="Preview student" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                <option value="">Sample student</option>
                {students.students.map((s) => <option key={s.id} value={s.id}>{new StudentModel(s).fullName}</option>)}
              </select>
            ) : undefined} />
            <CardBody>
              {school ? <CardPreview template={live} school={school} student={chosen ?? null} scale={3.2} onMove={isImage && !readOnly ? move : undefined} onResizePhoto={readOnly ? undefined : resizePhoto} onResizeField={isImage && !readOnly ? resizeField : undefined} /> : <Alert tone="warning">Assign a school to preview with its logo and details.</Alert>}
            </CardBody>
          </Card>
          {isImage && !readOnly && <Alert tone="info">Drag the photo and each line of text into place (arrow keys also work), then Save changes. Drag the blue dot on the photo to resize it, or the dot on a text box to change the box width and height (the text size stays the same; set it on the left); hold Shift to keep its shape. Boxes stay inside the card. Tick “Move the title separately” on a field to drag its title on its own. Set text size and fonts on the left.</Alert>}
          <span className="hint faint">Preview is drawn from the saved settings plus your unsaved edits. Dimensions are in millimetres.</span>
        </div>
      </div>
    </>
  );
}

export default function TemplateEditorPage() {
  const { templateId } = useParams();
  const { data: template, loading, error, setData } = useAsync(async () => {
    const all = await api.templates.list(undefined, true);
    return all.find((t) => t.id === templateId) ?? null;
  }, [templateId]);

  if (loading && !template) return <div className="skeleton" style={{ height: 300 }} />;
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!template) return <Card><EmptyState icon={<ImageIcon size={24} />} title="Template not found" action={<Link className="btn" to="/templates">Back to templates</Link>} /></Card>;
  return <TemplateEditor key={template.id} template={template} onSaved={setData} />;
}
