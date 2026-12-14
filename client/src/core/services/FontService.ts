import { BaseService } from './BaseService';
import type { CardFont } from '../../types/api';

export class FontService extends BaseService {
  async list(schoolId?: string): Promise<CardFont[]> {
    return (await this.http.get<{ fonts: CardFont[] }>('/api/fonts', { schoolId })).fonts;
  }

  /** Omit schoolId (main admin) to share the font with every school. */
  async upload(file: File, schoolId?: string | null): Promise<CardFont> {
    const fd = new FormData();
    if (schoolId) fd.append('schoolId', schoolId);
    fd.append('file', file);
    return (await this.http.post<{ font: CardFont }>('/api/fonts', fd)).font;
  }
}
