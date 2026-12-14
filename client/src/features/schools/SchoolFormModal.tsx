import { useState, type FormEvent } from 'react';
import { api } from '../../core/api';
import { ApiError } from '../../core/http/ApiError';
import { useToast } from '../../hooks/useToast';
import type { SchoolInput, SchoolSummary } from '../../types/api';
import { Alert, Button, ColorField, DropZone, Modal, TextField } from '../../components/ui';

interface Props {
  school: SchoolSummary | null; // null = create
  onClose: () => void;
  onSaved: () => void;
}

export function SchoolFormModal({ school, onClose, onSaved }: Props) {
  const toast = useToast();
  const [form, setForm] = useState<SchoolInput>({
    name: school?.name ?? '',
    code: school?.code ?? '',
    address: school?.address ?? '',
    phone: school?.phone ?? '',
    email: school?.email ?? '',
    website: school?.website ?? '',
    principalName: school?.principalName ?? '',
    primaryColor: school?.primaryColor ?? '#1e3a8a',
    accentColor: school?.accentColor ?? '#0ea5e9',
  });
  const [logo, setLogo] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof SchoolInput>(key: K, value: SchoolInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const text = (key: 'name' | 'code' | 'address' | 'phone' | 'email' | 'website' | 'principalName') => ({
    value: form[key] ?? '',
    onChange: (e: { target: { value: string } }) => set(key, e.target.value),
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload: SchoolInput = { ...form, email: form.email || null };
      const saved = school ? await api.schools.update(school.id, payload) : await api.schools.create(payload);
      if (logo) await api.schools.uploadLogo(saved.id, logo);
      toast.success(school ? 'School updated' : 'School created');
      onSaved();
    } catch (err) {
      setError(ApiError.messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={school ? 'Edit school' : 'Add school'}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="school-form" loading={busy}>{school ? 'Save changes' : 'Create school'}</Button>
        </>
      }
    >
      <form id="school-form" className="form-grid" onSubmit={submit}>
        {error && <div className="full"><Alert tone="danger">{error}</Alert></div>}
        <TextField label="School name" required {...text('name')} />
        <TextField label="School code" required hint="Letters, numbers, - and _" disabled={Boolean(school)} {...text('code')} />
        <TextField label="Principal" {...text('principalName')} />
        <TextField label="Phone" {...text('phone')} />
        <TextField label="Email" type="email" {...text('email')} />
        <TextField label="Website" {...text('website')} />
        <TextField className="full" label="Address" {...text('address')} />
        <ColorField label="Primary colour" value={form.primaryColor ?? '#1e3a8a'} onChange={(v) => set('primaryColor', v)} />
        <ColorField label="Accent colour" value={form.accentColor ?? '#0ea5e9'} onChange={(v) => set('accentColor', v)} />
        <div className="full">
          <DropZone title="Logo" accept="image/png,image/jpeg,image/webp" file={logo} onFile={setLogo} currentUrl={school?.logoFileId ? api.fileUrl(school.logoFileId) : null} hint="PNG, JPG or WebP, up to 5 MB. Shown on the card header." />
        </div>
      </form>
    </Modal>
  );
}
