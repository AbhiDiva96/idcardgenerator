import { describe, expect, it } from 'vitest';
import { assertSchoolAccess, resolveSchoolScope, type AuthContext } from './rbac.js';

const base = { userId: 'u', email: 'e@x.com', name: 'n', sessionId: 's' };
const mainAdmin: AuthContext = { ...base, role: 'MAIN_ADMIN', assignedSchoolIds: [] };
const schoolAdmin: AuthContext = { ...base, role: 'SCHOOL_ADMIN', assignedSchoolIds: ['A', 'B'] };
const unassigned: AuthContext = { ...base, role: 'SCHOOL_ADMIN', assignedSchoolIds: [] };

describe('resolveSchoolScope', () => {
  it('lets main admin pick any school or none', () => {
    expect(resolveSchoolScope(mainAdmin, 'Z')).toBe('Z');
    expect(resolveSchoolScope(mainAdmin)).toBeNull();
  });
  it('requires a schoolId for main admin when requested', () => {
    expect(() => resolveSchoolScope(mainAdmin, undefined, { requireForMainAdmin: true })).toThrow();
  });
  it('rejects a school admin requesting an unassigned school', () => {
    expect(() => resolveSchoolScope(schoolAdmin, 'OTHER')).toThrow(/access/i);
  });
  it('accepts an assigned school and defaults to the first one', () => {
    expect(resolveSchoolScope(schoolAdmin, 'B')).toBe('B');
    expect(resolveSchoolScope(schoolAdmin)).toBe('A');
  });
  it('rejects a school admin with no active assignment', () => {
    expect(() => resolveSchoolScope(unassigned)).toThrow();
  });
});

describe('assertSchoolAccess', () => {
  it('allows main admin everywhere and school admin only on assigned schools', () => {
    expect(() => assertSchoolAccess(mainAdmin, 'X')).not.toThrow();
    expect(() => assertSchoolAccess(schoolAdmin, 'A')).not.toThrow();
    expect(() => assertSchoolAccess(schoolAdmin, 'X')).toThrow();
  });
});

describe('vendor', () => {
  const vendor: AuthContext = { ...base, role: 'VENDOR', assignedSchoolIds: ['V1'] };
  it('is limited to the schools they created', () => {
    expect(resolveSchoolScope(vendor, 'V1')).toBe('V1');
    expect(() => resolveSchoolScope(vendor, 'A')).toThrow();
    expect(() => assertSchoolAccess(vendor, 'A')).toThrow();
  });
  it('has no school until one is registered', () => {
    expect(() => resolveSchoolScope({ ...vendor, assignedSchoolIds: [] })).toThrow();
  });
});
