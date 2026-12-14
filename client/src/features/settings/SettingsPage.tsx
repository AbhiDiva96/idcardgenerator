import { useState, type FormEvent } from 'react';
import { ApiError } from '../../core/http/ApiError';
import { api } from '../../core/api';
import { useAsync } from '../../hooks/useAsync';
import { useToast } from '../../hooks/useToast';
import { formatDateTime } from '../../models/format';
import type { PlatformSettings } from '../../types/api';
import { Alert, Badge, Button, Card, CardBody, CardHeader, PageHeader, TableSkeleton, TextField } from '../../components/ui';

export default function SettingsPage() {
  const toast = useToast();
  const { data: settings, loading, error, setData } = useAsync(() => api.settings.get(), []);
  const { data: logs, loading: logsLoading } = useAsync(() => api.settings.auditLogs(30), []);
  const [draft, setDraft] = useState<PlatformSettings | null>(null);
  const form = draft ?? settings;
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    try {
      setData(await api.settings.update(form));
      setDraft(null);
      toast.success('Settings saved');
    } catch (err) {
      toast.error(ApiError.messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const set = <K extends keyof PlatformSettings>(k: K, v: PlatformSettings[K]) => setDraft((d) => { const base = d ?? settings; return base ? { ...base, [k]: v } : d; });

  return (
    <>
      <PageHeader title="Platform settings" description="Defaults used across all schools, and a trail of important actions." />
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <Card>
          <CardHeader title="Defaults" />
          <CardBody>
            {loading || !form ? <TableSkeleton rows={4} cols={1} /> : (
              <form className="stack" onSubmit={submit}>
                <TextField label="Platform name" value={form.platformName} onChange={(e) => set('platformName', e.target.value)} />
                <TextField label="Support email" type="email" value={form.supportEmail} onChange={(e) => set('supportEmail', e.target.value)} />
                <TextField label="Default academic year" value={form.defaultAcademicYear} onChange={(e) => set('defaultAcademicYear', e.target.value)} />
                <div><Button variant="primary" type="submit" loading={busy}>Save settings</Button></div>
              </form>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Recent activity" subtitle="Latest audited actions" />
          {logsLoading ? <TableSkeleton rows={6} cols={2} /> : (
            <div className="table-wrap">
              <table className="table stack-sm">
                <thead><tr><th>When</th><th>Action</th><th>By</th></tr></thead>
                <tbody>
                  {logs?.map((l) => (
                    <tr key={l.id}>
                      <td className="muted" style={{ whiteSpace: 'nowrap' }}>{formatDateTime(l.createdAt)}</td>
                      <td><Badge>{l.action.replace(/_/g, ' ').toLowerCase()}</Badge>{l.school && <div className="faint" style={{ fontSize: 12 }}>{l.school.name}</div>}</td>
                      <td>{l.actor?.name ?? 'System'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
