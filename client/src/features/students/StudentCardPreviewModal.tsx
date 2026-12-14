import { useState } from 'react';
import { IdCard, Pencil } from 'lucide-react';
import { api } from '../../core/api';
import { useAsync } from '../../hooks/useAsync';
import { StudentModel } from '../../models/StudentModel';
import type { SchoolSummary, Student } from '../../types/api';
import { Alert, Button, EmptyState, Modal, SelectField, TableSkeleton } from '../../components/ui';
import { CardPreview } from '../templates/components/CardPreview';

interface Props {
  student: Student;
  school?: SchoolSummary;
  onClose: () => void;
  onEdit: () => void;
  /** Omitted for school admins, who don't print cards. */
  onGenerate?: () => void;
}

export function StudentCardPreviewModal({ student, school, onClose, onEdit, onGenerate }: Props) {
  const [pickedTemplate, setPickedTemplate] = useState('');
  const { data: templates, loading, error } = useAsync(() => api.templates.list(student.schoolId), [student.schoolId]);
  const template =
    templates?.find((t) => t.id === pickedTemplate) ?? templates?.find((t) => t.isDefault) ?? templates?.[0];
  const m = new StudentModel(student);

  return (
    <Modal
      title={`ID card preview: ${m.fullName}`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button icon={<Pencil size={14} />} onClick={onEdit}>Edit student</Button>
          {onGenerate && m.isActive && (
            <Button variant="primary" icon={<IdCard size={14} />} onClick={onGenerate}>Generate ID card</Button>
          )}
        </>
      }
    >
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && !templates ? (
        <TableSkeleton rows={4} cols={2} />
      ) : template && school ? (
        <div className="stack">
          <SelectField
            label="Card design"
            value={template.id}
            onChange={(e) => setPickedTemplate(e.target.value)}
            options={(templates ?? []).map((t) => ({ value: t.id, label: t.name }))}
          />
          {!m.hasPhoto && <Alert tone="warning">This student has no photo yet. Use Edit student to upload one.</Alert>}
          <CardPreview template={template} school={school} student={student} scale={3.2} />
        </div>
      ) : (
        !error && <EmptyState icon={<IdCard size={22} />} title="No card design available" description="The main admin adds card designs." />
      )}
    </Modal>
  );
}
