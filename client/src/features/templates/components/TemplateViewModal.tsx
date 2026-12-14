import { useState } from 'react';
import { api } from '../../../core/api';
import { useAsync } from '../../../hooks/useAsync';
import { StudentModel } from '../../../models/StudentModel';
import type { CardTemplate, SchoolSummary } from '../../../types/api';
import { Modal, SelectField } from '../../../components/ui';
import { CardPreview } from './CardPreview';

interface Props {
  template: CardTemplate;
  school: SchoolSummary;
  onClose: () => void;
}

/** Large view of a template, with sample details or a real student of the school. */
export function TemplateViewModal({ template, school, onClose }: Props) {
  const [studentId, setStudentId] = useState('');
  const { data } = useAsync(() => api.students.list({ schoolId: school.id, status: 'ACTIVE', pageSize: 100 }), [school.id]);
  const students = data?.students ?? [];

  return (
    <Modal title={template.name} size="lg" onClose={onClose}>
      <div className="stack">
        {students.length > 0 && (
          <SelectField
            label="Show with"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            options={[{ value: '', label: 'Sample student' }, ...students.map((s) => ({ value: s.id, label: new StudentModel(s).fullName }))]}
          />
        )}
        <CardPreview template={template} school={school} student={students.find((s) => s.id === studentId) ?? null} scale={4.4} />
      </div>
    </Modal>
  );
}
