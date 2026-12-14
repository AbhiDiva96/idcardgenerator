import { STANDARD_FIELDS } from './customFields';
import type { CardTemplate, CardTemplateConfig, FrontFieldConfig } from '../../types/api';

/** Switches a config to the uploaded-image layout, giving every movable item a starting position. */
export function toImageLayout(config: CardTemplateConfig): CardTemplateConfig {
  return {
    ...config,
    layout: 'IMAGE',
    photo: { ...config.photo, xPct: config.photo.xPct ?? 30, yPct: config.photo.yPct ?? 22 },
    // offer every printable detail, hidden until the user ticks it
    frontFields: [
      ...config.frontFields,
      ...STANDARD_FIELDS.filter(([key]) => !config.frontFields.some((f) => f.key === key)).map(([key, label]): FrontFieldConfig => ({ key, label, visible: false, fontSizePt: 7, bold: false, color: '#0f172a', align: 'left' as const })),
    ].map((f, i) => ({ ...f, xPct: f.xPct ?? 5, yPct: f.yPct ?? Math.min(94, 58 + i * 6), wPct: f.wPct ?? 90 })),
    back: { ...config.back, qrXPct: config.back.qrXPct ?? 38, qrYPct: config.back.qrYPct ?? 40 },
  };
}

const CARD_LONG = 87;
const CARD_SHORT = 57;

/** Width and height always follow from the orientation. */
export function cardSizeMm(orientation: CardTemplate['orientation']) {
  return orientation === 'PORTRAIT' ? { widthMm: CARD_SHORT, heightMm: CARD_LONG } : { widthMm: CARD_LONG, heightMm: CARD_SHORT };
}

/** Card size matching the artwork's proportions, so the design is never stretched or cropped. */
export async function cardSizeForImage(file: File): Promise<Pick<CardTemplate, 'orientation' | 'widthMm' | 'heightMm'>> {
  const bitmap = await createImageBitmap(file);
  const landscape = bitmap.width > bitmap.height;
  const ratio = Math.min(bitmap.width, bitmap.height) / Math.max(bitmap.width, bitmap.height);
  bitmap.close();
  // the card is always the standard size; the artwork is fitted to it, so it must be close in shape
  if (Math.abs(ratio / (CARD_SHORT / CARD_LONG) - 1) > 0.12) {
    throw new Error('This image is not shaped like an ID card. Crop it to 57 × 87 (or 87 × 57) and try again.');
  }
  const orientation = landscape ? 'LANDSCAPE' : 'PORTRAIT';
  return { orientation, ...cardSizeMm(orientation) };
}
