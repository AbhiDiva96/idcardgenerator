import { useMemo, useState, type FormEvent } from 'react';
import { api } from '../../core/api';
import { ApiError } from '../../core/http/ApiError';
import { useAsync } from '../../hooks/useAsync';
import { customFieldsOf } from '../templates/customFields';
import { useToast } from '../../hooks/useToast';
import { StudentModel } from '../../models/StudentModel';
import type { SchoolSummary, Student, StudentInput } from '../../types/api';
import { DraftCardPreview } from './DraftCardPreview';
import { Alert, Button, DropZone, Modal, SelectField, TextAreaField, TextField } from '../../components/ui';

interface Props {
  student: Student | null; // null = create
  schoolId: string; // '' when a main admin must pick
  schools: SchoolSummary[];
  onClose: () => void;
  onSaved: () => void;
}

const GENDERS = ['Male', 'Female', 'Other'].map((g) => ({ value: g, label: g }));
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((g) => ({ value: g, label: g }));

interface FormState {
  admissionNumber: string; firstName: string; lastName: string; dateOfBirth: string;
  gender: string; bloodGroup: string; className: string; section: string; rollNumber: string;
  academicYear: string; guardianName: string; motherName: string; panNumber: string; emergencyContact: string; address: string;
}

const toForm = (s: Student | null): FormState => ({
  admissionNumber: s?.admissionNumber ?? '', firstName: s?.firstName ?? '', lastName: s?.lastName ?? '',
  dateOfBirth: s?.dateOfBirth?.slice(0, 10) ?? '', gender: s?.gender ?? '', bloodGroup: s?.bloodGroup ?? '',
  className: s?.className ?? '', section: s?.section ?? '', rollNumber: s?.rollNumber ?? '',
  academicYear: s?.academicYear ?? '', guardianName: s?.guardianName ?? '',
  motherName: s?.motherName ?? '', panNumber: s?.panNumber ?? '',
  emergencyContact: s?.emergencyContact ?? '', address: s?.address ?? '',
});

export function StudentFormModal({ student, schoolId, schools, onClose, onSaved }: Props) {
  const toast = useToast();
  const [form, setForm] = useState<FormState>(() => toForm(student));
  const [targetSchool, setTargetSchool] = useState(schoolId);
  const [photo, setPhoto] = useState<File | null>(null);
  const [custom, setCustom] = useState<Record<string, string>>(() => student?.customFields ?? {});
  const formSchoolId = student?.schoolId ?? targetSchool;
  const { data: templates } = useAsync(() => (formSchoolId ? api.templates.list(formSchoolId) : Promise.resolve([])), [formSchoolId]);
  const customFields = customFieldsOf(templates ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const photoPreview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  const existingPhoto = student?.photoFileId ? api.fileUrl(student.photoFileId) : null;

  const bind = (key: keyof FormState) => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!student && !targetSchool) return setError('Choose a school for this student.');
    setBusy(true);
    setError(null);
    try {
      const payload: StudentInput = { ...form, dateOfBirth: form.dateOfBirth || null, customFields: custom };
      const saved = student
        ? await api.students.update(student.id, payload)
        : await api.students.create({ ...payload, schoolId: targetSchool });
      if (photo) await api.students.uploadPhoto(saved.id, photo);
      toast.success(student ? `${new StudentModel(saved).fullName} updated` : `${new StudentModel(saved).fullName} added`);
      onSaved();
    } catch (err) {
      setError(ApiError.messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={student ? 'Edit student' : 'Add student'}
      size="xl"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="student-form" loading={busy}>{student ? 'Save changes' : 'Add student'}</Button>
        </>
      }
    >
      <div className="with-preview">
      <form id="student-form" className="stack" onSubmit={submit}>
        {error && <Alert tone="danger">{error}</Alert>}

        <DropZone title="Student photo" camera cropOnPick cropAspect={0.8} accept="image/png,image/jpeg,image/webp" file={photo} onFile={setPhoto} currentUrl={existingPhoto} hint="JPG, PNG or WebP, up to 5 MB. Used on the card front." />

        <div className="form-grid">
          {!student && !schoolId && (
            <SelectField className="full" label="School" required value={targetSchool} onChange={(e) => setTargetSchool(e.target.value)} placeholder="Select school…" options={schools.map((s) => ({ value: s.id, label: s.name }))} />
          )}
          <TextField label="Admission number" required disabled={Boolean(student)} hint="Unique within the school" {...bind('admissionNumber')} />
          <TextField label="Academic year" placeholder="2026-27" {...bind('academicYear')} />
          <TextField label="First name" required {...bind('firstName')} />
          <TextField label="Last name" {...bind('lastName')} />
          <TextField label="Class" required placeholder="e.g. 10" {...bind('className')} />
          <TextField label="Section" placeholder="e.g. A" {...bind('section')} />
          <TextField label="Roll number" {...bind('rollNumber')} />
          <TextField label="Date of birth" type="date" {...bind('dateOfBirth')} />
          <SelectField label="Gender" placeholder="—" options={GENDERS} {...bind('gender')} />
          <SelectField label="Blood group" placeholder="—" options={BLOOD} {...bind('bloodGroup')} />
          <TextField label="Father / guardian name" {...bind('guardianName')} />
          <TextField label="Mother name" {...bind('motherName')} />
          <TextField label="PAN number" {...bind('panNumber')} />
          <TextField label="Emergency contact" type="tel" {...bind('emergencyContact')} />
          <TextAreaField className="full" label="Address" {...bind('address')} />
          {customFields.map((f) => (
            <TextField key={f.key} label={f.label} maxLength={200} value={custom[f.key] ?? ''} onChange={(e) => setCustom((c) => ({ ...c, [f.key]: e.target.value }))} />
          ))}
        </div>
      </form>
      <aside aria-label="Card preview">
        <DraftCardPreview
          school={schools.find((s) => s.id === (student?.schoolId ?? targetSchool))}
          photoUrl={photoPreview}
          draft={{ ...form, customFields: custom, id: student?.id ?? 'draft', schoolId: student?.schoolId ?? targetSchool, photoFileId: student?.photoFileId ?? null, status: student?.status ?? 'ACTIVE' }}
        />
      </aside>
      </div>
    </Modal>
  );
}
