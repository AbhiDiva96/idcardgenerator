import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../core/api';
import type { AuthUser } from '../types/api';
import { AuthContext, type AuthContextValue } from './auth-context';

const SCHOOL_KEY = 'sms_active_school_id';

const readStored = (): string => {
  try {
    return sessionStorage.getItem(SCHOOL_KEY) ?? '';
  } catch {
    return '';
  }
};
const writeStored = (id: string) => {
  try {
    if (id) sessionStorage.setItem(SCHOOL_KEY, id);
    else sessionStorage.removeItem(SCHOOL_KEY);
  } catch {
    /* storage unavailable */
  }
};

/** Picks a valid school for the user. School admins always get a school; main admins may stay on "all". */
function resolveSchool(user: AuthUser | null, preferred: string): string {
  if (!user) return '';
  if (preferred && user.schools.some((s) => s.id === preferred)) return preferred;
  return user.role !== 'MAIN_ADMIN' ? (user.schools[0]?.id ?? '') : '';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeSchoolId, setSchool] = useState<string>(readStored);

  const adopt = useCallback((u: AuthUser | null) => {
    setUser(u);
    setSchool((prev) => {
      const next = resolveSchool(u, prev);
      writeStored(next);
      return next;
    });
  }, []);

  useEffect(() => {
    api.auth
      .me()
      .then(adopt)
      .catch(() => adopt(null))
      .finally(() => setLoading(false));
  }, [adopt]);

  const login = useCallback(
    async (email: string, password: string) => {
      await api.auth.login(email, password);
      // The login payload omits the full school list for main admins, so load the canonical profile.
      const u = await api.auth.me();
      adopt(u);
      return u;
    },
    [adopt]
  );

  const refreshUser = useCallback(async () => {
    adopt(await api.auth.me());
  }, [adopt]);

  const logout = useCallback(async () => {
    await api.auth.logout().catch(() => undefined);
    adopt(null);
  }, [adopt]);

  const setActiveSchoolId = useCallback((id: string) => {
    setSchool(id);
    writeStored(id);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, activeSchoolId, setActiveSchoolId, login, logout, refreshUser }),
    [user, loading, activeSchoolId, setActiveSchoolId, login, logout, refreshUser]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
