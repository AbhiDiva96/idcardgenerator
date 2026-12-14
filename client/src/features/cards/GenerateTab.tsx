import { useState } from 'react';
import { IdCard, Search } from 'lucide-react';
import { api } from '../../core/api';
import { ApiError } from '../../core/http/ApiError';
import { useAsync } from '../../hooks/useAsync';
import { useAuth, useSchoolScope } from '../../hooks/useAuth';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useToast } from '../../hooks/useToast';
import { StudentModel } from '../../models/StudentModel';
import type { LayoutMode, Student } from '../../types/api';
import { Alert, Avatar, Badge, Button, Card, CardBody, CardHeader, CheckboxField, EmptyState, Pagination, SelectField, TableSkeleton } from '../../components/ui';
import { LAYOUTS } from './layouts';
import { CardPreview } from '../templates/components/CardPreview';

const MAX_CARDS = 500;

interface Props {
  initialSelection: string[];
  initialSchoolId?: string;
  onQueued: () => void;
}

export function GenerateTab({ initialSelection, initialSchoolId, onQueued }: Props) {
  const toast = useToast();
  const { schools, activeSchoolId } = useSchoolScope();
  const { setActiveSchoolId } = useAuth();
  const [pickedSchool, setPickedSchool] = useState(initialSchoolId ?? '');
  const schoolId = activeSchoolId || pickedSchool;
  const school = schools.find((s) => s.id === schoolId);

  const [pickedTemplate, setPickedTemplate] = useState('');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('SHEET_17X11');
  const [cutMarks, setCutMarks] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set(initialSelection));
  const [known, setKnown] = useState<Map<string, Student>>(new Map());
  const [search, setSearch] = useState('');
  const [className, setClassName] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const q = useDebouncedValue(search.trim());
  const [selectingAll, setSelectingAll] = useState(false);

  const changeSchool = (id: string) => {
    if (activeSchoolId) setActiveSchoolId(id);
    else setPickedSchool(id);
    // students and designs belong to one school
    setSelected(new Set());
    setKnown(new Map());
    setClassName('');
    setSearch('');
    setPage(1);
  };

  // every student matching the search and class, not just the page on screen
  const selectAllMatching = async () => {
    setSelectingAll(true);
    try {
      const found: Student[] = [];
      for (let p = 1; found.length < MAX_CARDS; p++) {
        const result = await api.students.list({ schoolId, q, className, status: 'ACTIVE', page: p, pageSize: 100 });
        found.push(...result.students);
        if (p >= result.pagination.totalPages) break;
      }
      const picked = found.slice(0, MAX_CARDS);
      setKnown((prev) => new Map([...prev, ...picked.map((s): [string, Student] => [s.id, s])]));
      setSelected(new Set(picked.map((s) => s.id)));
    } catch (err) {
      toast.error(ApiError.messageOf(err));
    } finally {
      setSelectingAll(false);
    }
  };

  const { data: templates } = useAsync(() => (schoolId ? api.templates.list(schoolId) : Promise.resolve([])), [schoolId]);
  const templateId = templates?.some((t) => t.id === pickedTemplate)
    ? pickedTemplate
    : ((templates?.find((t) => t.isDefault) ?? templates?.[0])?.id ?? '');

  const { data: list, loading } = useAsync(
    async () => {
      if (!schoolId) return null;
      const result = await api.students.list({ schoolId, q, className, status: 'ACTIVE', page, pageSize: 25 });
      // remembered so selections made on earlier pages can still be previewed
      setKnown((prev) => new Map([...prev, ...result.students.map((s): [string, Student] => [s.id, s])]));
      return result;
    },
    [schoolId, q, className, page]
  );

  const rows = list?.students ?? [];
  const template = templates?.find((t) => t.id === templateId);
  const previewStudent = [...selected].map((id) => known.get(id)).find(Boolean) ?? rows[0] ?? null;
  const pageAll = rows.length > 0 && rows.every((s) => selected.has(s.id));

  const toggle = (id: string) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const togglePage = () => setSelected((prev) => { const n = new Set(prev); rows.forEach((s) => (pageAll ? n.delete(s.id) : n.add(s.id))); return n; });

  const generate = async () => {
    if (!template || selected.size === 0) return;
    setBusy(true);
    try {
      await api.generation.create({ schoolId, templateId: template.id, studentIds: [...selected], layoutMode, includeCutMarks: LAYOUTS[layoutMode].isSheet && cutMarks });
      toast.success(`Making ${selected.size} cards. The download appears here when ready.`);
      setSelected(new Set());
      onQueued();
    } catch (err) {
      toast.error(ApiError.messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const step = (n: number, title: string) => <span className="step-title"><span className="step-no">{n}</span>{title}</span>;

  const schoolCard = (
    <Card>
      <CardHeader title={step(1, 'School')} />
      <CardBody>
        <SelectField label="Which school are you printing for?" value={schoolId} onChange={(e) => changeSchool(e.target.value)} placeholder="Select school…" options={schools.map((s) => ({ value: s.id, label: s.name }))} />
        {schools.length === 0 && <Alert tone="warning">No schools yet. Add one under Schools first.</Alert>}
      </CardBody>
    </Card>
  );

  if (!schoolId) return schoolCard;

  const total = list?.pagination.total ?? 0;

  return (
    <>
    <div className="split">
      <div className="stack">
        {schoolCard}
        <Card>
          <CardHeader title={step(2, 'Card design')} />
          <CardBody className="stack">
            {templates && templates.length === 0 ? (
              <Alert tone="warning">{school?.name ?? 'This school'} has no card design yet. Add one under Card designs.</Alert>
            ) : (
              <div className="grid cols-3">
                {(templates ?? []).map((t) => (
                  <button key={t.id} type="button" className="select-card design-option" aria-pressed={t.id === templateId} onClick={() => setPickedTemplate(t.id)}>
                    {school && <span className="design-thumb" aria-hidden><CardPreview template={t} school={school} scale={1.5} zoomable={false} /></span>}
                    <strong>{t.name}</strong>
                  </button>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={step(3, 'Students')}
            subtitle={`${selected.size} selected (up to ${MAX_CARDS})`}
            actions={<>
              {total > 0 && <Button size="sm" loading={selectingAll} onClick={() => void selectAllMatching()}>Select all {Math.min(total, MAX_CARDS)}</Button>}
              {selected.size > 0 && <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>}
            </>}
          />
          <div className="toolbar">
            <div className="search"><Search size={16} /><input className="input" type="search" aria-label="Search students" placeholder="Search students" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
            <select className="select" aria-label="Class" value={className} onChange={(e) => { setClassName(e.target.value); setPage(1); }}>
              <option value="">All classes</option>
              {list?.filters.classes.map((c) => <option key={c} value={c}>Class {c}</option>)}
            </select>
          </div>
          {loading && !list ? <TableSkeleton rows={6} cols={4} /> : rows.length === 0 ? (
            <EmptyState icon={<IdCard size={22} />} title="No students found" description="Add or import students first, or adjust your search." />
          ) : (
            <div className="table-wrap">
              <table className="table stack-sm has-pick">
                <thead><tr><th style={{ width: 40 }}><input type="checkbox" aria-label="Select all on page" checked={pageAll} onChange={togglePage} /></th><th>Student</th><th>Admission no.</th><th>Class</th><th>Photo</th></tr></thead>
                <tbody>
                  {rows.map((s) => {
                    const m = new StudentModel(s);
                    return (
                      <tr key={s.id} className={selected.has(s.id) ? 'selected' : ''}>
                        <td className="pick"><input type="checkbox" aria-label={`Select ${m.fullName}`} checked={selected.has(s.id)} onChange={() => toggle(s.id)} /></td>
                        <td><div className="cell-user"><Avatar name={m.fullName} src={m.hasPhoto ? api.fileUrl(s.photoFileId!) : null} /><strong>{m.fullName}</strong></div></td>
                        <td className="mono" data-label="Admission no.">{s.admissionNumber}</td>
                        <td data-label="Class">{m.classLabel}</td>
                        <td data-label="Photo">{m.hasPhoto ? <Badge tone="success">Yes</Badge> : <Badge tone="warning">Missing</Badge>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {list && list.pagination.total > 0 && <Pagination data={list.pagination} onPage={setPage} />}
        </Card>
      </div>

      <div className="editor-preview stack">
        <Card>
          <CardHeader title="Preview" subtitle={previewStudent ? new StudentModel(previewStudent).fullName : 'Sample data'} />
          <CardBody>
            {template && school ? <CardPreview template={template} school={school} student={previewStudent} scale={2.8} /> : <EmptyState icon={<IdCard size={22} />} title="Choose a design" />}
          </CardBody>
        </Card>
      </div>
    </div>

    <Card className="print-format">
      <CardHeader title={step(4, 'File type')} />
      <CardBody className="stack">
        <div className="grid cols-3">
          {(Object.keys(LAYOUTS) as LayoutMode[]).map((mode) => (
            <button key={mode} type="button" className="select-card" aria-pressed={mode === layoutMode} onClick={() => setLayoutMode(mode)}>
              <strong>{LAYOUTS[mode].label}</strong>
              <div className="muted" style={{ fontSize: 12.5 }}>{LAYOUTS[mode].hint}</div>
            </button>
          ))}
        </div>
        {LAYOUTS[layoutMode].isSheet && <CheckboxField label="Include cut marks" checked={cutMarks} onChange={(e) => setCutMarks(e.target.checked)} />}
      </CardBody>
    </Card>

    <div className="print-bar">
      <span>
        {selected.size === 0 ? 'Select students to continue' : !template ? 'Choose a card design to continue' : <><strong>{selected.size} card{selected.size === 1 ? '' : 's'}</strong> · {LAYOUTS[layoutMode].short}</>}
      </span>
      <Button variant="primary" icon={<IdCard size={18} />} loading={busy} disabled={!template || selected.size === 0 || selected.size > MAX_CARDS} onClick={() => void generate()}>
        Create print file
      </Button>
    </div>
    </>
  );
}
