import { BaseService } from './BaseService';
import type { AuthUser } from '../../types/api';

export class AuthService extends BaseService {
  async me(): Promise<AuthUser> {
    return (await this.http.get<{ user: AuthUser }>('/api/auth/me')).user;
  }

  async login(email: string, password: string): Promise<AuthUser> {
    return (await this.http.post<{ user: AuthUser }>('/api/auth/login', { email, password })).user;
  }

  async logout(): Promise<void> {
    await this.http.post('/api/auth/logout');
  }
}
