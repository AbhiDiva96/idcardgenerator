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
  const isVendor = user?.role === 'VENDOR';
  const schools = user?.schools ?? [];
  const activeSchool = schools.find((s) => s.id === activeSchoolId) ?? null;
  return {
    isMainAdmin,
    /** Vendors register schools and students but cannot download anything. */
    isVendor,
    /** Main admin or vendor: can design and print cards. */
    isStaff: isMainAdmin || isVendor,
    schools,
    activeSchool,
    /** '' means "all schools" (main admin only). */
    activeSchoolId,
    /** School id to send for operations that require one. */
    requireSchoolId: activeSchoolId || undefined,
  };
}
