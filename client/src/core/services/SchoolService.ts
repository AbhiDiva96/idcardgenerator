import { BaseService } from './BaseService';
import type { SchoolInput, SchoolSummary } from '../../types/api';

export class SchoolService extends BaseService {
  async list(): Promise<SchoolSummary[]> {
    return (await this.http.get<{ schools: SchoolSummary[] }>('/api/schools')).schools;
  }

  async create(input: SchoolInput): Promise<SchoolSummary> {
    return (await this.http.post<{ school: SchoolSummary }>('/api/schools', input)).school;
  }

  async update(id: string, input: SchoolInput): Promise<SchoolSummary> {
    return (await this.http.patch<{ school: SchoolSummary }>(`/api/schools/${id}`, input)).school;
  }

  async uploadLogo(id: string, file: File): Promise<SchoolSummary> {
    const fd = new FormData();
    fd.append('file', file);
    return (await this.http.post<{ school: SchoolSummary }>(`/api/schools/${id}/logo`, fd)).school;
  }

  exportStudentsUrl(id: string): string {
    return this.http.url(`/api/schools/${id}/students/export`);
  }
}
