import type { CardFont } from '../../../types/api';

interface Props {
  label: string;
  fonts: CardFont[];
  value: string;
  onChange: (id: string) => void;
  /** Wording for "no own font"; omit for the card-wide default. */
  inheritLabel?: string;
}

const BASIC = [['sans', 'Sans-serif'], ['serif', 'Serif'], ['mono', 'Monospace']];

export function FontSelect({ label, fonts, value, onChange, inheritLabel }: Props) {
  const groups = [...new Set(fonts.map((f) => f.group))];
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        {inheritLabel && <option value="">{inheritLabel}</option>}
        <optgroup label="Basic">{BASIC.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</optgroup>
        {groups.map((group) => (
          <optgroup key={group} label={group}>
            {fonts.filter((f) => f.group === group).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
