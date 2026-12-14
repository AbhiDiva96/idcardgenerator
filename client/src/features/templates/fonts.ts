import type { CardTemplateConfig } from '../../types/api';

const GENERIC: Record<string, string> = {
  sans: 'Inter, system-ui, sans-serif',
  serif: 'Georgia, serif',
  mono: 'ui-monospace, monospace',
};

// same naming as the server, so preview and PDF agree
export const fontStack = (id: string) => GENERIC[id] ?? `'card-font-${id.replace(/[^a-z0-9-]/g, '-')}', Arial, sans-serif`;

/** Stylesheet that declares the fonts a card uses, or null when it only uses system fonts. */
export function fontCssUrl(cfg: CardTemplateConfig): string | null {
  const ids = [cfg.fontFamily, ...cfg.frontFields.flatMap((f) => [f.font, f.labelFont])].filter(
    (id): id is string => Boolean(id) && !GENERIC[id as string]
  );
  return ids.length ? `/api/fonts/css?ids=${encodeURIComponent([...new Set(ids)].sort().join(','))}` : null;
}
