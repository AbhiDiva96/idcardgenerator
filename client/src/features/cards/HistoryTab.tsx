import { useState } from 'react';
import { Download, IdCard, RotateCcw } from 'lucide-react';
import { api } from '../../core/api';
import { ApiError } from '../../core/http/ApiError';
import { useAsync } from '../../hooks/useAsync';
import { useSchoolScope } from '../../hooks/useAuth';
import { usePolling } from '../../hooks/usePolling';
import { useToast } from '../../hooks/useToast';
import { JobProgress, JobStatus } from '../../models/JobModel';
import { formatBytes, formatDateTime } from '../../models/format';
import { LAYOUTS } from './layouts';
import { Alert, Button, Card, EmptyState, LinkButton, ProgressBar, StatusBadge, TableSkeleton } from '../../components/ui';

export function HistoryTab() {
  const toast = useToast();
  const { activeSchoolId, isVendor } = useSchoolScope();
  const { data: jobs, loading, error, reload } = useAsync(() => api.generation.list(activeSchoolId || undefined), [activeSchoolId]);
  const [retrying, setRetrying] = useState<string | null>(null);

  usePolling(() => reload(true), Boolean(jobs?.some((j) => JobStatus.isRunning(j.status))), 2000);

  const retry = async (id: string) => {
    setRetrying(id);
    try {
      await api.generation.retry(id);
      toast.success('Retry queued');
      void reload(true);
    } catch (err) {
      toast.error(ApiError.messageOf(err));
    } finally {
      setRetrying(null);
    }
  };

  if (error) return <Alert tone="danger">{error}</Alert>;
  return (
    <Card>
      {loading && !jobs ? <TableSkeleton /> : !jobs?.length ? (
        <EmptyState icon={<IdCard size={24} />} title="No card batches yet" description="Generated files will appear here with a secure download link." />
      ) : (
        <div className="table-wrap">
          <table className="table stack-sm">
            <thead><tr><th>Requested</th>{!activeSchoolId && <th>School</th>}<th>Design</th><th className="num">Cards</th><th style={{ width: 200 }}>Progress</th><th>Status</th><th /></tr></thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id}>
                  <td data-label="Requested">{formatDateTime(j.createdAt)}</td>
                  {!activeSchoolId && <td data-label="School">{j.school?.name}</td>}
                  <td data-label="Design">{j.template?.name ?? '—'}<div className="faint" style={{ fontSize: 12 }}>{LAYOUTS[j.layoutMode].short}{j.includeCutMarks ? ' · cut marks' : ''}</div></td>
                  <td className="num" data-label="Cards">{j.totalCards}</td>
                  <td className="wide"><ProgressBar percent={JobProgress.ofGeneration(j)} tone={j.status === 'FAILED' ? 'danger' : j.status === 'COMPLETED' ? 'success' : undefined} />{j.status === 'FAILED' && j.errorMessage && <div className="faint" style={{ fontSize: 12, color: 'var(--danger)' }}>{j.errorMessage}</div>}</td>
                  <td data-label="Status"><StatusBadge status={j.status} /></td>
                  <td className="actions">
                    <div className="row" style={{ justifyContent: 'flex-end' }}>
                      {j.status === 'COMPLETED' && !isVendor && <LinkButton size="sm" variant="primary" href={api.generation.downloadUrl(j.id)} icon={<Download size={14} />} download>{j.layoutMode.startsWith('ZIP') ? 'ZIP' : 'PDF'}{j.outputFile ? ` · ${formatBytes(j.outputFile.sizeBytes)}` : ''}</LinkButton>}
                      {j.status === 'FAILED' && <Button size="sm" icon={<RotateCcw size={14} />} loading={retrying === j.id} onClick={() => void retry(j.id)}>Retry</Button>}
                    </div>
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
