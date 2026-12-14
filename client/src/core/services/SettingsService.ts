import { BaseService } from './BaseService';
import type { AuditLogEntry, PlatformSettings } from '../../types/api';

export class SettingsService extends BaseService {
  async get(): Promise<PlatformSettings> {
    return (await this.http.get<{ settings: PlatformSettings }>('/api/settings')).settings;
  }

  async update(input: Partial<PlatformSettings>): Promise<PlatformSettings> {
    return (await this.http.patch<{ settings: PlatformSettings }>('/api/settings', input)).settings;
  }

  async auditLogs(limit = 50): Promise<AuditLogEntry[]> {
    return (await this.http.get<{ logs: AuditLogEntry[] }>('/api/settings/audit-logs', { limit })).logs;
  }
}
