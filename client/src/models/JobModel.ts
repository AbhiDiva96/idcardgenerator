import type { CardGenerationJob, ImportJob } from '../types/api';

type AnyStatus = ImportJob['status'] | CardGenerationJob['status'];
type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/** Status semantics shared by import and card-generation jobs. */
export class JobStatus {
  static isRunning(status: AnyStatus): boolean {
    return status === 'QUEUED' || status === 'PROCESSING';
  }

  static tone(status: AnyStatus): Tone {
    switch (status) {
      case 'COMPLETED':
        return 'success';
      case 'COMPLETED_WITH_ERRORS':
        return 'warning';
      case 'FAILED':
        return 'danger';
      case 'PROCESSING':
        return 'info';
      default:
        return 'neutral';
    }
  }

  static label(status: AnyStatus): string {
    return status.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
  }
}

export class JobProgress {
  static percent(done: number, total: number): number {
    return total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  }

  static ofImport(job: ImportJob): number {
    return job.status === 'COMPLETED' || job.status === 'COMPLETED_WITH_ERRORS'
      ? 100
      : JobProgress.percent(job.processedRows, job.totalRows);
  }

  static ofGeneration(job: CardGenerationJob): number {
    return job.status === 'COMPLETED' ? 100 : JobProgress.percent(job.processedCards, job.totalCards);
  }
}
