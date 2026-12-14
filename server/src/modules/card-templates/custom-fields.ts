import { z } from 'zod';
import { prisma } from '../../lib/db/prisma.js';

/**
 * Extra student details a card design asks for (e.g. "Bus Route"). The template's field list is the only
 * definition; values are kept in Student.customFields, so a new design never needs a database migration.
 */
export const CUSTOM_KEY_PATTERN = /^custom:[a-z0-9_]{1,30}$/;

export const customValuesSchema = z
  .record(z.string().regex(CUSTOM_KEY_PATTERN), z.string().trim().max(200))
  .refine((v) => Object.keys(v).length <= 30, 'Too many custom fields');

export interface CustomField {
  key: string;
  label: string;
}

/** Custom fields of every active design the school can use (its own and the all-schools ones). */
export async function getSchoolCustomFields(schoolId: string | null): Promise<CustomField[]> {
  const templates = await prisma.cardTemplate.findMany({
    where: { isActive: true, OR: [{ schoolId: null }, ...(schoolId ? [{ schoolId }] : [])] },
    orderBy: { createdAt: 'asc' },
    select: { configJson: true },
  });
  const found = new Map<string, string>();
  for (const t of templates) {
    const fields = (t.configJson as { frontFields?: CustomField[] } | null)?.frontFields ?? [];
    for (const f of fields) {
      if (CUSTOM_KEY_PATTERN.test(f.key) && !found.has(f.key)) found.set(f.key, f.label || f.key.slice(7));
    }
  }
  return [...found].map(([key, label]) => ({ key, label }));
}

/** Merges submitted values over stored ones; a blank value removes the entry. */
export function mergeCustomValues(stored: unknown, incoming: Record<string, string>): Record<string, string> {
  const merged = { ...(stored as Record<string, string> | null), ...incoming };
  return Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== ''));
}
