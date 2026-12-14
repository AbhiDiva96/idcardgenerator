import { useState } from 'react';
import { TextField } from './Fields';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}

/** Number input that doesn't fight the typist: out-of-range or empty text is only corrected on leaving. */
export function NumberField({ label, value, min, max, step = 1, onChange }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <TextField
      label={label}
      type="number"
      min={min}
      max={max}
      step={step}
      value={draft ?? String(value)}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value && n >= min && n <= max) onChange(n);
      }}
      onBlur={() => {
        if (draft) onChange(Math.min(max, Math.max(min, Number(draft) || value)));
        setDraft(null);
      }}
    />
  );
}
