import { BaseService } from './BaseService';
import type { ImportJob } from '../../types/api';

export interface ImportUpload {
  file: File;
  schoolId: string;
  templateId?: string;
  duplicateMode: ImportJob['duplicateMode'];
}

export class ImportService extends BaseService {
  async list(schoolId?: string): Promise<ImportJob[]> {
    return (await this.http.get<{ jobs: ImportJob[] }>('/api/students/imports', { schoolId })).jobs;
  }

  async get(id: string): Promise<ImportJob> {
    return (await this.http.get<{ job: ImportJob }>(`/api/students/imports/${id}`)).job;
  }

  async upload(input: ImportUpload): Promise<ImportJob> {
    const fd = new FormData();
    fd.append('file', input.file);
    fd.append('schoolId', input.schoolId);
    fd.append('duplicateMode', input.duplicateMode);
    if (input.templateId) fd.append('templateId', input.templateId);
    return (await this.http.post<{ job: ImportJob }>('/api/students/imports', fd)).job;
  }

  /** Includes the extra columns the school's card designs ask for. */
  sampleTemplateUrl(schoolId?: string): string {
    return this.http.url(`/api/students/import-template${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : ''}`);
  }

  errorReportUrl(id: string): string {
    return this.http.url(`/api/students/imports/${id}/errors`);
  }
}
