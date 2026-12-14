import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { FrontFieldConfig } from '../../../types/api';
import { Button, SelectField, TextField } from '../../../components/ui';
import { newCustomKey, STANDARD_FIELDS } from '../customFields';

const NEW = 'new';
const TEXT = 'text';

interface Props {
  fields: FrontFieldConfig[];
  onAdd: (field: Pick<FrontFieldConfig, 'key' | 'label'>) => void;
}

export function AddFieldControl({ fields, onAdd }: Props) {
  const [choice, setChoice] = useState(NEW);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | undefined>();
  const available = STANDARD_FIELDS.filter(([key]) => !fields.some((f) => f.key === key));
  const standard = available.find(([key]) => key === choice);

  const add = () => {
    if (choice === TEXT) {
      onAdd({ key: `text:${Math.random().toString(36).slice(2, 10)}`, label: '' });
      return setChoice(NEW);
    }
    if (standard) {
      onAdd({ key: standard[0], label: standard[1] });
      return setChoice(NEW);
    }
    const result = newCustomKey(name, fields);
    if ('error' in result) return setError(result.error);
    onAdd({ key: result.key, label: name.trim() });
    setName('');
    setError(undefined);
  };

  return (
    <div className="stack" style={{ gap: 8, border: '1px dashed var(--border-strong)', borderRadius: 8, padding: 10 }}>
      <SelectField
        label="Add a field"
        value={standard || choice === TEXT ? choice : NEW}
        onChange={(e) => { setChoice(e.target.value); setError(undefined); }}
        options={[{ value: NEW, label: 'New field of your own…' }, { value: TEXT, label: 'Fixed text (same on every card)' }, ...available.map(([value, label]) => ({ value, label }))]}
      />
      {!standard && choice !== TEXT && (
        <TextField
          label="Field name"
          placeholder="e.g. Bus Route, House"
          maxLength={40}
          value={name}
          error={error}
          hint="Also appears in the student form and Excel sheet"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
        />
      )}
      <div><Button size="sm" icon={<Plus size={14} />} onClick={add}>Add to card</Button></div>
    </div>
  );
}
