import type { ReactNode } from 'react';
import type { CardTemplate, CardTemplateConfig, FrontFieldConfig, CardFont } from '../../../types/api';
import { FontSelect } from './FontSelect';
import { AddFieldControl } from './AddFieldControl';
import { isCustomKey } from '../customFields';
import { Button, NumberField, CheckboxField, ColorField, SelectField, TextAreaField, TextField } from '../../../components/ui';

export type ConfigEditor = (mutate: (draft: CardTemplateConfig) => void) => void;

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="card" open style={{ overflow: 'hidden' }}>
      <summary className="card-header" style={{ cursor: 'pointer', listStyle: 'none', fontWeight: 650 }}>{title}</summary>
      <div className="card-body form-grid">{children}</div>
    </details>
  );
}

const num = (v: string, fallback: number) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : fallback);

interface BasicsProps {
  meta: Pick<CardTemplate, 'name' | 'description' | 'orientation' | 'widthMm' | 'heightMm'>;
  onMeta: (patch: Partial<BasicsProps['meta']>) => void;
  disabled: boolean;
}

export function BasicsSection({ meta, onMeta, disabled }: BasicsProps) {
  return (
    <Section title="Card size">
      <TextField className="full" label="Name" required disabled={disabled} value={meta.name} onChange={(e) => onMeta({ name: e.target.value })} />
      <TextAreaField className="full" label="Description" disabled={disabled} value={meta.description ?? ''} onChange={(e) => onMeta({ description: e.target.value })} />
      <SelectField label="Orientation" disabled={disabled} value={meta.orientation} onChange={(e) => onMeta({ orientation: e.target.value as CardTemplate['orientation'] })} options={[{ value: 'PORTRAIT', label: 'Portrait (57 × 87 mm)' }, { value: 'LANDSCAPE', label: 'Landscape (87 × 57 mm)' }]} />
    </Section>
  );
}

export function StyleSection({ cfg, edit, fonts }: { cfg: CardTemplateConfig; edit: ConfigEditor; fonts: CardFont[] }) {
  return (
    <Section title="Colours & style">
      <FontSelect label="Card font" fonts={fonts} value={cfg.fontFamily} onChange={(id) => edit((c) => { c.fontFamily = id; })} />
      <div />
      <ColorField label="Background" value={cfg.frontBgColor} onChange={(v) => edit((c) => { c.frontBgColor = v; })} />
      <ColorField label="Border" value={cfg.borderColor} onChange={(v) => edit((c) => { c.borderColor = v; })} />
      <div />
      <TextField label="Corner radius (mm)" type="number" min={0} max={8} step={0.5} value={cfg.borderRadiusMm} onChange={(e) => edit((c) => { c.borderRadiusMm = num(e.target.value, 0); })} />
      <TextField label="Padding (mm)" type="number" min={1} max={8} step={0.5} value={cfg.paddingMm} onChange={(e) => edit((c) => { c.paddingMm = num(e.target.value, 3); })} />
    </Section>
  );
}

export function HeaderSection({ cfg, edit }: { cfg: CardTemplateConfig; edit: ConfigEditor }) {
  const h = cfg.header;
  return (
    <Section title="Header & logo">
      <div className="full"><CheckboxField label="Show school logo" checked={h.showLogo} onChange={(e) => edit((c) => { c.header.showLogo = e.target.checked; })} /></div>
      <SelectField label="Logo position" value={h.logoPosition} onChange={(e) => edit((c) => { c.header.logoPosition = e.target.value as typeof h.logoPosition; })} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'right', label: 'Right' }]} />
      <TextField label="Title override" hint="Blank = school name" maxLength={80} value={h.titleOverride ?? ''} onChange={(e) => edit((c) => { c.header.titleOverride = e.target.value; })} />
      <TextField className="full" label="Subtitle" maxLength={80} value={h.subtitle} onChange={(e) => edit((c) => { c.header.subtitle = e.target.value; })} />
      <ColorField label="Header background" value={h.backgroundColor} onChange={(v) => edit((c) => { c.header.backgroundColor = v; })} />
      <ColorField label="Header text" value={h.textColor} onChange={(v) => edit((c) => { c.header.textColor = v; })} />
      <ColorField label="Accent" value={h.accentColor} onChange={(v) => edit((c) => { c.header.accentColor = v; })} />
    </Section>
  );
}

export function PhotoSection({ cfg, edit }: { cfg: CardTemplateConfig; edit: ConfigEditor }) {
  const p = cfg.photo;
  return (
    <Section title="Student photo">
      <SelectField label="Shape" value={p.shape} onChange={(e) => edit((c) => { c.photo.shape = e.target.value as typeof p.shape; })} options={[{ value: 'rounded', label: 'Rounded' }, { value: 'rect', label: 'Square corners' }, { value: 'circle', label: 'Circle / oval' }, { value: 'hexagon', label: 'Hexagon' }]} />
      <SelectField label="Fit" hint="Cover crops, never stretches" value={p.objectFit} onChange={(e) => edit((c) => { c.photo.objectFit = e.target.value as typeof p.objectFit; })} options={[{ value: 'cover', label: 'Cover (crop to fill)' }, { value: 'contain', label: 'Contain (show all)' }]} />
      <NumberField label="Width (mm)" min={8} max={80} step={0.5} value={p.widthMm} onChange={(v) => edit((c) => { c.photo.widthMm = v; })} />
      <NumberField label="Height (mm)" min={8} max={100} step={0.5} value={p.heightMm} onChange={(v) => edit((c) => { c.photo.heightMm = v; })} />
      <ColorField label="Photo border" value={p.borderColor} onChange={(v) => edit((c) => { c.photo.borderColor = v; })} />
    </Section>
  );
}

export function FrontFieldsSection({ cfg, edit, fonts }: { cfg: CardTemplateConfig; edit: ConfigEditor; fonts: CardFont[] }) {
  const update = (i: number, patch: Partial<FrontFieldConfig>) => edit((c) => { Object.assign(c.frontFields[i], patch); });
  return (
    <Section title="Front fields">
      <div className="full stack" style={{ gap: 10 }}>
        {cfg.frontFields.map((f, i) => (
          <div key={f.key} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10, display: 'grid', gap: 8, gridTemplateColumns: 'auto 1fr 70px', alignItems: 'end', opacity: f.visible ? 1 : 0.6 }}>
            <CheckboxField label="" aria-label={`Show ${f.label}`} checked={f.visible} onChange={(e) => update(i, { visible: e.target.checked })} />
            <TextField label={f.key.startsWith('text:') ? 'Title (optional)' : isCustomKey(f.key) ? 'Title (your field)' : `Title (${f.key})`} maxLength={40} value={f.label} onChange={(e) => update(i, { label: e.target.value })} />
            <NumberField label="Size pt" min={4} max={40} step={0.5} value={f.fontSizePt} onChange={(v) => update(i, { fontSizePt: v })} />
            <span />
            <div className="row">
              {cfg.frontFields.length > 1 && <Button size="sm" variant="ghost" aria-label={`Remove ${f.label}`} onClick={() => edit((c) => { c.frontFields.splice(i, 1); })}>Remove</Button>}
              <CheckboxField label="Bold" checked={f.bold} onChange={(e) => update(i, { bold: e.target.checked })} />
              <select className="select" style={{ width: 'auto', height: 30 }} aria-label="Alignment" value={f.align} onChange={(e) => update(i, { align: e.target.value as FrontFieldConfig['align'] })}>
                <option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option>
              </select>
            </div>
            <input type="color" className="input input-color" aria-label="Text colour" value={f.color} onChange={(e) => update(i, { color: e.target.value })} />
            <div className="stack" style={{ gridColumn: '1 / -1', gap: 8 }}>
              {f.key.startsWith('text:') && <TextField label="Text" maxLength={200} value={f.text ?? ''} onChange={(e) => update(i, { text: e.target.value })} />}
              <CheckboxField label="Print the title on the card" checked={f.showLabel ?? (cfg.layout === 'IMAGE' ? Boolean(cfg.showFieldLabels) : f.key !== 'fullName')} onChange={(e) => update(i, { showLabel: e.target.checked })} />
              {cfg.layout === 'IMAGE' && (
                <>
                  <NumberField label="Box width (% of card)" min={10} max={100 - (f.xPct ?? 5)} step={1} value={f.wPct ?? 90} onChange={(v) => update(i, { wPct: Math.min(v, 100 - (f.xPct ?? 5)) })} />
                  <NumberField label={f.hPct === undefined ? 'Box height (% of card), auto' : 'Box height (% of card)'} min={3} max={100 - (f.yPct ?? 58 + i * 6)} step={1} value={f.hPct ?? 6} onChange={(v) => update(i, { hPct: v })} />
                  {(f.showLabel ?? Boolean(cfg.showFieldLabels)) && f.label && (
                    <CheckboxField
                      label="Move the title separately (drag it on the card)"
                      checked={f.labelXPct !== undefined}
                      onChange={(e) => update(i, e.target.checked
                        ? { labelXPct: Math.max(0, (f.xPct ?? 5) - 2), labelYPct: Math.max(0, (f.yPct ?? 58 + i * 6) - 4) }
                        : { labelXPct: undefined, labelYPct: undefined })}
                    />
                  )}
                </>
              )}
              <div className="form-grid">
                <FontSelect label={f.key.startsWith('text:') ? 'Text font' : 'Value font'} fonts={fonts} inheritLabel="Same as card" value={f.font ?? ''} onChange={(id) => update(i, { font: id || undefined })} />
                <FontSelect label="Title font" fonts={fonts} inheritLabel="Same as card" value={f.labelFont ?? ''} onChange={(id) => update(i, { labelFont: id || undefined })} />
              </div>
            </div>
          </div>
        ))}
        <AddFieldControl
          fields={cfg.frontFields}
          onAdd={(field) => edit((c) => { c.frontFields.push({ ...field, visible: true, fontSizePt: 7, bold: false, color: '#0f172a', align: 'left', xPct: 5, yPct: 50, wPct: 60 }); })}
        />
      </div>
    </Section>
  );
}
