import { BaseService } from './BaseService';
import type { ManagedUser, UserRole } from '../../types/api';

export interface UserInput {
  email?: string;
  name?: string;
  password?: string;
  role?: UserRole;
  schoolIds?: string[];
  isActive?: boolean;
}

export class UserService extends BaseService {
  async list(): Promise<ManagedUser[]> {
    return (await this.http.get<{ users: ManagedUser[] }>('/api/users')).users;
  }

  async create(input: UserInput): Promise<ManagedUser> {
    return (await this.http.post<{ user: ManagedUser }>('/api/users', input)).user;
  }

  async update(id: string, input: Omit<UserInput, 'email'>): Promise<ManagedUser> {
    return (await this.http.patch<{ user: ManagedUser }>(`/api/users/${id}`, input)).user;
  }
}
