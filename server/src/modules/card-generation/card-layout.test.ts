import { describe, expect, it } from 'vitest';
import { createDefaultTemplateConfig, cardTemplateConfigSchema } from '../card-templates/card-template.schema.js';
import { buildPrintDocumentHtml, type RenderStudentData } from './card-renderer.js';

const school = { id: 's', name: 'S', code: 'S', address: null, phone: null, email: null, website: null, principalName: null, primaryColor: '#000000', accentColor: '#000000' };
const student: RenderStudentData = {
  id: 'st', admissionNumber: 'A1', firstName: 'Aarav', lastName: 'Sharma', dateOfBirth: new Date('2011-05-14'), gender: null, bloodGroup: null,
  className: '10', section: 'A', rollNumber: '12', academicYear: null, guardianName: 'Rajesh Sharma', emergencyContact: null, address: '42 Green Park Avenue',
};
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function render(frontFields: ReturnType<typeof createDefaultTemplateConfig>['frontFields']) {
  const config = { ...createDefaultTemplateConfig(), layout: 'IMAGE' as const, frontFields };
  expect(cardTemplateConfigSchema.safeParse(config).success).toBe(true);
  const { html } = await buildPrintDocumentHtml({
    school, students: [student], layoutMode: 'SINGLE_CARD_DUPLEX', includeCutMarks: false,
    template: { id: 't', name: 'T', orientation: 'PORTRAIT', widthMm: 57, heightMm: 87, frontBgDataUrl: PIXEL, config },
  });
  return html;
}
const field = (over: object) => ({ key: 'rollNumber', label: 'Roll No.', visible: true, fontSizePt: 7, bold: false, color: '#000000', align: 'left', showLabel: true, xPct: 10, yPct: 60, wPct: 50, ...over }) as ReturnType<typeof createDefaultTemplateConfig>['frontFields'][number];

describe('image card text boxes', () => {
  it('keeps a box inside the card even if it was saved too wide', async () => {
    const html = await render([field({ xPct: 70, wPct: 90 })]);
    expect(html).toContain('left:70%');
    expect(html).toContain('width:30%'); // 100 - 70
  });
  it('prints the title as its own box when it has a position, and not twice', async () => {
    const html = await render([field({ labelXPct: 5, labelYPct: 55 })]);
    expect(html).toMatch(/field-label" style="position:absolute;left:5%;top:55%/);
    expect(html.match(/Roll No\./g)?.length).toBe(1);
  });
  it('keeps the title inline when it has no separate position', async () => {
    const html = await render([field({})]);
    expect(html).toContain('<span class="field-label">Roll No.: </span>12');
  });
  it('gives a resized box its own height and keeps the text size', async () => {
    const html = await render([field({ hPct: 10, fontSizePt: 9, wPct: 12 })]);
    expect(html).toContain('height:10%');
    expect(html).toContain('white-space:normal');
    expect(html).toContain('font-size:9pt');
  });
  it('accepts the new properties in the template schema and rejects unknown ones', () => {
    const base = createDefaultTemplateConfig();
    const ok = { ...base, frontFields: [field({ hPct: 12, labelXPct: 3, labelYPct: 40 })] };
    expect(cardTemplateConfigSchema.safeParse(ok).success).toBe(true);
    const bad = { ...base, frontFields: [field({ hPct: 200 })] };
    expect(cardTemplateConfigSchema.safeParse(bad).success).toBe(false);
    const unknown = { ...base, frontFields: [field({ bogus: 1 })] };
    expect(cardTemplateConfigSchema.safeParse(unknown).success).toBe(false);
  });
});
