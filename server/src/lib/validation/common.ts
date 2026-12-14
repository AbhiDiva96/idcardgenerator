import { z } from 'zod';

export const uuidSchema = z.string().uuid('Invalid UUID identifier');

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code like #1e3a8a');

/**
 * Prevents CSV/Excel formula injection (CWE-1236) by prefixing dangerous leading characters
 * (=, +, -, @, tab, CR) with a single quote when exporting spreadsheet cells.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.length === 0) return '';
  const first = str[0];
  if (first === '=' || first === '+' || first === '-' || first === '@' || first === '\t' || first === '\r') {
    return `'${str}`;
  }
  return str;
}
