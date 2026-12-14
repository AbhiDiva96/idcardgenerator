import { BaseService } from './BaseService';
import type { CardGenerationJob, LayoutMode } from '../../types/api';

export interface GenerationRequest {
  schoolId: string;
  templateId: string;
  studentIds: string[];
  layoutMode: LayoutMode;
  includeCutMarks: boolean;
}

export class GenerationService extends BaseService {
  async list(schoolId?: string): Promise<CardGenerationJob[]> {
    return (await this.http.get<{ jobs: CardGenerationJob[] }>('/api/card-generation-jobs', { schoolId })).jobs;
  }

  async create(req: GenerationRequest): Promise<CardGenerationJob> {
    return (await this.http.post<{ job: CardGenerationJob }>('/api/card-generation-jobs', req)).job;
  }

  async retry(id: string): Promise<CardGenerationJob> {
    return (await this.http.post<{ job: CardGenerationJob }>(`/api/card-generation-jobs/${id}/retry`)).job;
  }

  downloadUrl(id: string): string {
    return this.http.url(`/api/card-generation-jobs/${id}/download`);
  }
}
