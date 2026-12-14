import type { CardTemplate, CustomFieldKey, FrontFieldConfig, StudentFieldKey } from '../../types/api';

/** Built-in details that can be added to any design. */
export const STANDARD_FIELDS: [StudentFieldKey, string][] = [
  ['fullName', 'Name'], ['admissionNumber', 'Adm. No'], ['classSection', 'Class & section'], ['className', 'Class'],
  ['section', 'Section'], ['rollNumber', 'Roll No'], ['dateOfBirth', 'D.O.B'], ['bloodGroup', 'Blood Group'],
  ['academicYear', 'Session'], ['guardianName', 'Father'], ['motherName', 'Mother'], ['panNumber', 'PAN No'],
  ['emergencyContact', 'Mobile'], ['address', 'Address'],
];

export const isCustomKey = (key: string): key is CustomFieldKey => key.startsWith('custom:');

const simplify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

// column headings the Excel import already understands, which a new field must not reuse
const RESERVED = new Set(
  [...STANDARD_FIELDS.flat(), 'admissionNo', 'admNo', 'firstName', 'lastName', 'grade', 'rollNumber', 'gender', 'dob', 'guardian', 'guardianName', 'fatherName', 'parentName', 'motherName', 'pan', 'panNumber', 'phone', 'contact', 'emergencyContact', 'academicYear', 'status'].map(simplify)
);

/** A new custom field for this label, or a message saying why it can't be added. */
export function newCustomKey(label: string, existing: FrontFieldConfig[]): { key: CustomFieldKey } | { error: string } {
  const name = label.trim();
  if (!name) return { error: 'Type a name for the field.' };
  if (existing.some((f) => f.label.toLowerCase() === name.toLowerCase())) return { error: 'This card already has a field with that name.' };
  if (RESERVED.has(simplify(name))) return { error: 'That is a standard detail. Pick it from the list instead.' };
  // names in non-Latin scripts simplify to nothing, so give those a random key
  let key: CustomFieldKey = `custom:${simplify(name).slice(0, 30) || `f${Math.random().toString(36).slice(2, 10)}`}`;
  if (existing.some((f) => f.key === key)) key = `custom:f${Math.random().toString(36).slice(2, 10)}`;
  return { key };
}

/** Custom fields asked for by any of these (active) designs. */
export function customFieldsOf(templates: CardTemplate[]): { key: CustomFieldKey; label: string }[] {
  const found = new Map<CustomFieldKey, string>();
  for (const t of templates) {
    if (!t.isActive) continue;
    for (const f of t.configJson.frontFields) if (isCustomKey(f.key) && !found.has(f.key)) found.set(f.key, f.label);
  }
  return [...found].map(([key, label]) => ({ key, label }));
}
