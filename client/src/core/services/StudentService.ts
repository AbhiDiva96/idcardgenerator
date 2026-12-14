import { BaseService } from './BaseService';
import type { Student, StudentInput, StudentListQuery, StudentListResult } from '../../types/api';

export class StudentService extends BaseService {
  list(query: StudentListQuery): Promise<StudentListResult> {
    return this.http.get<StudentListResult>('/api/students', { ...query });
  }

  async create(input: StudentInput): Promise<Student> {
    return (await this.http.post<{ student: Student }>('/api/students', input)).student;
  }

  async update(id: string, input: StudentInput): Promise<Student> {
    return (await this.http.patch<{ student: Student }>(`/api/students/${id}`, input)).student;
  }

  /** Soft-deactivates; the record is retained for audit and reprints. */
  async deactivate(id: string): Promise<Student> {
    return (await this.http.delete<{ student: Student }>(`/api/students/${id}`)).student;
  }

  /** Students already on a generated card batch are deactivated instead of erased. */
  bulkDelete(studentIds: string[]): Promise<{ deleted: number; deactivated: number }> {
    return this.http.post<{ deleted: number; deactivated: number }>('/api/students/bulk-delete', { studentIds });
  }

  reactivate(id: string): Promise<Student> {
    return this.update(id, { status: 'ACTIVE' });
  }

  async uploadPhoto(id: string, file: File): Promise<Student> {
    const fd = new FormData();
    fd.append('file', file);
    return (await this.http.post<{ student: Student }>(`/api/students/${id}/photo`, fd)).student;
  }
}
