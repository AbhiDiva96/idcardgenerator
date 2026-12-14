import type { ReactNode } from 'react';
import { JobStatus } from '../../models/JobModel';

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'brand' | 'neutral';

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge ${tone !== 'neutral' ? `badge-${tone}` : ''}`}>{children}</span>;
}

export function StatusBadge({ status }: { status: Parameters<typeof JobStatus.tone>[0] }) {
  return <Badge tone={JobStatus.tone(status)}>{JobStatus.label(status)}</Badge>;
}

export function ActiveBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? 'success' : 'neutral'}>{active ? 'Active' : 'Inactive'}</Badge>;
}
