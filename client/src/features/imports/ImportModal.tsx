import { useState, type FormEvent } from 'react';
import { ArrowLeft, Download, Upload } from 'lucide-react';
import { api } from '../../core/api';
import { ApiError } from '../../core/http/ApiError';
import { useAsync } from '../../hooks/useAsync';
import { useSchoolScope } from '../../hooks/useAuth';
import { usePolling } from '../../hooks/usePolling';
import { useToast } from '../../hooks/useToast';
import { JobProgress, JobStatus } from '../../models/JobModel';
import { formatBytes, formatDateTime } from '../../models/format';
import type { ImportJob } from '../../types/api';
import { Alert, Badge, Button, Card, CardBody, CardHeader, DropZone, LinkButton, Modal, ProgressBar, SelectField, StatusBadge, TableSkeleton } from '../../components/ui';

const ERROR_LABEL: Record<string, string> = {
  VALIDATION: 'Invalid value',
  DUPLICATE_IN_FILE: 'Duplicate in file',
  DUPLICATE_IN_DB: 'Already exists',
  SYSTEM: 'System',
};

function UploadForm({ initialSchoolId = '', onUploaded }: { initialSchoolId?: string; onUploaded: (job: ImportJob) => void }) {
  const toast = useToast();
  const { isMainAdmin, schools, activeSchoolId } = useSchoolScope();
  const [pickedSchool, setPickedSchool] = useState(initialSchoolId);
  const [pickedTemplate, setPickedTemplate] = useState('');
  const schoolId = activeSchoolId || pickedSchool;
  const [duplicateMode, setDuplicateMode] = useState<ImportJob['duplicateMode']>('SKIP');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: templates } = useAsync(() => api.templates.list(schoolId || undefined), [schoolId]);
  const templateId = templates?.some((t) => t.id === pickedTemplate)
    ? pickedTemplate
    : ((templates?.find((t) => t.isDefault) ?? templates?.[0])?.id ?? '');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || !schoolId) return;
    setBusy(true);
    try {
      const job = await api.imports.upload({ file, schoolId, templateId: templateId || undefined, duplicateMode });
      toast.success('Import queued — rows are processed in the background');
      setFile(null);
      onUploaded(job);
    } catch (err) {
      toast.error(ApiError.messageOf(err, 'Upload failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
        <form className="stack" onSubmit={submit}>
          <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <span className="muted">Fill in the sample sheet, then upload it here.</span>
            <LinkButton size="sm" href={api.imports.sampleTemplateUrl(schoolId || undefined)} icon={<Download size={14} />} download>Sample template</LinkButton>
          </div>
          {isMainAdmin && !activeSchoolId && (
            <SelectField label="School" required value={schoolId} onChange={(e) => setPickedSchool(e.target.value)} placeholder="Select school…" options={schools.map((s) => ({ value: s.id, label: s.name }))} />
          )}
          <SelectField
            label="ID card format"
            hint="Students imported now will use this card design."
            value={templateId}
            onChange={(e) => setPickedTemplate(e.target.value)}
            placeholder="No template yet"
            options={(templates ?? []).map((t) => ({ value: t.id, label: `${t.name}${t.schoolId ? '' : ' (platform)'}` }))}
          />
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="field-label" style={{ marginBottom: 6 }}>If an admission number already exists</legend>
            <div className="stack" style={{ gap: 8 }}>
              <label className="check"><input type="radio" name="dup" checked={duplicateMode === 'SKIP'} onChange={() => setDuplicateMode('SKIP')} /> Skip it and report it <Badge tone="success">Recommended</Badge></label>
              <label className="check"><input type="radio" name="dup" checked={duplicateMode === 'UPDATE'} onChange={() => setDuplicateMode('UPDATE')} /> Update the existing student</label>
            </div>
          </fieldset>
          <DropZone accept=".xlsx" file={file} onFile={setFile} hint="Excel .xlsx, up to 10 MB" maxMb={10} />
          <Button variant="primary" type="submit" icon={<Upload size={16} />} loading={busy} disabled={!file || !schoolId}>Start import</Button>
        </form>
  );
}

function JobDetail({ job }: { job: ImportJob }) {
  const { isVendor } = useSchoolScope();
  const running = JobStatus.isRunning(job.status);
  return (
    <Card>
      <CardHeader
        title={job.originalFile?.originalName ?? 'Import'}
        subtitle={`${formatDateTime(job.createdAt)}${job.originalFile ? ` · ${formatBytes(job.originalFile.sizeBytes)}` : ''}${job.template ? ` · ${job.template.name}` : ''}`}
        actions={<>
          <StatusBadge status={job.status} />
          {!isVendor && job.errorCount + job.skippedCount > 0 && <LinkButton size="sm" href={api.imports.errorReportUrl(job.id)} icon={<Download size={14} />} download>Error report</LinkButton>}
        </>}
      />
      <CardBody className="stack">
        <ProgressBar percent={JobProgress.ofImport(job)} tone={job.status === 'FAILED' ? 'danger' : job.status === 'COMPLETED' ? 'success' : undefined} />
        <div className="grid cols-4">
          {[['Total rows', job.totalRows], ['Added', job.successCount], ['Skipped', job.skippedCount], ['Errors', job.errorCount]].map(([label, n]) => (
            <div key={label}><div className="stat-value" style={{ fontSize: 20 }}>{n}</div><div className="stat-label">{label}</div></div>
          ))}
        </div>
        {running && <Alert tone="info">Processing… this window updates automatically. You can also close it; the import keeps running.</Alert>}
        {job.status === 'FAILED' && <Alert tone="danger">{job.errorMessage ?? 'The import failed.'}</Alert>}
        {job.duplicateMode === 'SKIP' && job.skippedCount > 0 && <Alert tone="info">Duplicates were skipped, not overwritten. Existing students are unchanged.</Alert>}
      </CardBody>
      {job.rowErrors && job.rowErrors.length > 0 && (
        <div className="table-wrap">
          <table className="table stack-sm">
            <thead><tr><th>Row</th><th>Admission no.</th><th>Type</th><th>Field</th><th>Problem</th></tr></thead>
            <tbody>
              {job.rowErrors.map((r) => (
                <tr key={r.id}>
                  <td className="mono" data-label="Row">{r.rowNumber}</td>
                  <td className="mono" data-label="Admission no.">{r.admissionNumber ?? '—'}</td>
                  <td data-label="Type"><Badge tone={r.errorType === 'VALIDATION' ? 'danger' : 'warning'}>{ERROR_LABEL[r.errorType] ?? r.errorType}</Badge></td>
                  <td data-label="Field">{r.field ?? '—'}</td>
                  <td data-label="Problem">{r.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** Excel import popup: upload a sheet, follow its progress and see past imports. */
export function ImportModal({ initialSchoolId, onClose }: { initialSchoolId?: string; onClose: () => void }) {
  const { activeSchoolId } = useSchoolScope();
  const { data: jobs, loading, reload } = useAsync(() => api.imports.list(activeSchoolId || undefined), [activeSchoolId]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data: detail, reload: reloadDetail } = useAsync(() => (selectedId ? api.imports.get(selectedId) : Promise.resolve(null)), [selectedId]);

  const anyRunning = Boolean(jobs?.some((j) => JobStatus.isRunning(j.status))) || Boolean(detail && JobStatus.isRunning(detail.status));
  usePolling(() => { void reload(true); void reloadDetail(true); }, anyRunning, 2000);

  return (
    <Modal title="Import students from Excel" size="lg" onClose={onClose}>
      {selectedId ? (
        <div className="stack">
          <div><Button size="sm" variant="ghost" icon={<ArrowLeft size={14} />} onClick={() => setSelectedId(null)}>Back to upload</Button></div>
          {detail?.id === selectedId ? <JobDetail job={detail} /> : <TableSkeleton rows={4} cols={4} />}
        </div>
      ) : (
        <div className="stack">
          <UploadForm initialSchoolId={initialSchoolId} onUploaded={(job) => { setSelectedId(job.id); void reload(true); }} />
          {loading && !jobs ? <TableSkeleton rows={2} cols={2} /> : Boolean(jobs?.length) && (
            <div>
              <div className="section-title" style={{ marginBottom: 6 }}>Past imports</div>
              <div style={{ border: '1px solid var(--border)', borderRadius: 8, maxHeight: 220, overflowY: 'auto' }}>
                {jobs!.map((j) => (
                  <button key={j.id} type="button" onClick={() => setSelectedId(j.id)}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 14px', border: 0, borderBottom: '1px solid var(--border)', background: 'transparent', cursor: 'pointer' }}>
                    <div className="row between">
                      <strong style={{ fontSize: 13.5, overflowWrap: 'anywhere' }}>{j.originalFile?.originalName ?? 'Import'}</strong>
                      <StatusBadge status={j.status} />
                    </div>
                    <span className="faint" style={{ fontSize: 12 }}>{formatDateTime(j.createdAt)} · {j.successCount}/{j.totalRows} added</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
