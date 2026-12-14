import { BaseService } from './BaseService';
import type { CardTemplate, CardTemplateConfig } from '../../types/api';

export interface TemplateInput {
  schoolId?: string | null;
  name?: string;
  description?: string | null;
  orientation?: CardTemplate['orientation'];
  widthMm?: number;
  heightMm?: number;
  isDefault?: boolean;
  isActive?: boolean;
  configJson?: CardTemplateConfig;
}

export class TemplateService extends BaseService {
  async list(schoolId?: string, includeInactive = false): Promise<CardTemplate[]> {
    return (
      await this.http.get<{ templates: CardTemplate[] }>('/api/card-templates', {
        schoolId,
        includeInactive: includeInactive || undefined,
      })
    ).templates;
  }

  async create(input: TemplateInput): Promise<CardTemplate> {
    return (await this.http.post<{ template: CardTemplate }>('/api/card-templates', input)).template;
  }

  async update(id: string, input: TemplateInput): Promise<CardTemplate> {
    return (await this.http.patch<{ template: CardTemplate }>(`/api/card-templates/${id}`, input)).template;
  }

  /** Templates already used for card batches are archived rather than erased. */
  remove(id: string): Promise<{ archived: boolean }> {
    return this.http.delete<{ archived: boolean }>(`/api/card-templates/${id}`);
  }

  async clone(id: string, body: { schoolId?: string; name?: string } = {}): Promise<CardTemplate> {
    return (await this.http.post<{ template: CardTemplate }>(`/api/card-templates/${id}/clone`, body)).template;
  }

  async uploadBackgrounds(id: string, files: { front?: File; back?: File }): Promise<CardTemplate> {
    const fd = new FormData();
    if (files.front) fd.append('front', files.front);
    if (files.back) fd.append('back', files.back);
    return (await this.http.post<{ template: CardTemplate }>(`/api/card-templates/${id}/backgrounds`, fd)).template;
  }
}
