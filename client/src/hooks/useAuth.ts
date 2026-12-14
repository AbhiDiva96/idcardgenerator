import { useContext } from 'react';
import { AuthContext } from '../context/auth-context';

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Role + school scope derived from the authenticated user (server still enforces it). */
export function useSchoolScope() {
  const { user, activeSchoolId } = useAuth();
  const isMainAdmin = user?.role === 'MAIN_ADMIN';
  const schools = user?.schools ?? [];
  const activeSchool = schools.find((s) => s.id === activeSchoolId) ?? null;
  return {
    isMainAdmin,
    schools,
    activeSchool,
    /** '' means "all schools" (main admin only). */
    activeSchoolId,
    /** School id to send for operations that require one. */
    requireSchoolId: activeSchoolId || undefined,
  };
}
