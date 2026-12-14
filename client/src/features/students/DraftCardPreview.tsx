import { useState } from 'react';
import { api } from '../../core/api';
import { useAsync } from '../../hooks/useAsync';
import type { SchoolSummary, Student } from '../../types/api';
import { Alert, SelectField } from '../../components/ui';
import { CardPreview } from '../templates/components/CardPreview';

interface Props {
  school?: SchoolSummary;
  /** Unsaved form values shaped like a student. */
  draft: Student;
  /** Local object URL of a photo picked but not yet uploaded. */
  photoUrl: string | null;
}

/** Card preview that follows the student form as it is filled in. */
export function DraftCardPreview({ school, draft, photoUrl }: Props) {
  const [picked, setPicked] = useState('');
  const schoolId = school?.id ?? '';
  const { data: templates, error } = useAsync(() => (schoolId ? api.templates.list(schoolId) : Promise.resolve([])), [schoolId]);
  const template = templates?.find((t) => t.id === picked) ?? templates?.find((t) => t.isDefault) ?? templates?.[0];

  if (!school) return <Alert tone="info">Choose a school to see the card preview.</Alert>;
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!template) return templates ? <Alert tone="warning">No card template available for this school.</Alert> : <div className="skeleton" style={{ height: 300 }} />;

  return (
    <div className="stack">
      <SelectField label="Card design" value={template.id} onChange={(e) => setPicked(e.target.value)} options={(templates ?? []).map((t) => ({ value: t.id, label: t.name }))} />
      <CardPreview template={template} school={school} student={draft} photoUrl={photoUrl} scale={3.2} />
    </div>
  );
}
