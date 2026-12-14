import { Building2, GraduationCap, IdCard, LayoutDashboard, Palette, Settings, UserCog, type LucideIcon } from 'lucide-react';
import type { UserRole } from '../types/api';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: UserRole[];
  end?: boolean;
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

const ALL: UserRole[] = ['MAIN_ADMIN', 'SCHOOL_ADMIN'];

export const NAV_SECTIONS: NavSection[] = [
  {
    label: '',
    items: [
      { to: '/', label: 'Home', icon: LayoutDashboard, roles: ALL, end: true },
      { to: '/students', label: 'Students', icon: GraduationCap, roles: ALL },
      { to: '/templates', label: 'Card designs', icon: Palette, roles: ['MAIN_ADMIN'] },
      { to: '/cards', label: 'Print cards', icon: IdCard, roles: ['MAIN_ADMIN'] },
    ],
  },
  {
    label: 'Manage',
    items: [
      { to: '/schools', label: 'Schools', icon: Building2, roles: ['MAIN_ADMIN'] },
      { to: '/admins', label: 'School admins', icon: UserCog, roles: ['MAIN_ADMIN'] },
      { to: '/settings', label: 'Settings', icon: Settings, roles: ['MAIN_ADMIN'] },
    ],
  },
];
