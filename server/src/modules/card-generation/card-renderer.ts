import { fontFamilyName } from '../fonts/fonts.js';
import type { CardTemplateConfig, StudentFieldKey } from '../card-templates/card-template.schema.js';

export interface RenderSchoolData {
  id: string;
  name: string;
  code: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  principalName: string | null;
  primaryColor: string;
  accentColor: string;
  logoDataUrl?: string | null;
}

export interface RenderStudentData {
  id: string;
  admissionNumber: string;
  firstName: string;
  lastName: string | null;
  dateOfBirth: Date | null;
  gender: string | null;
  bloodGroup: string | null;
  className: string;
  section: string | null;
  rollNumber: string | null;
  academicYear: string | null;
  guardianName: string | null;
  motherName?: string | null;
  panNumber?: string | null;
  customFields?: Record<string, string> | null;
  emergencyContact: string | null;
  address: string | null;
  photoDataUrl?: string | null;
}

export interface RenderTemplateData {
  id: string;
  name: string;
  orientation: 'PORTRAIT' | 'LANDSCAPE';
  widthMm: number;
  heightMm: number;
  frontBgDataUrl?: string | null;
  backBgDataUrl?: string | null;
  config: CardTemplateConfig;
  /** @font-face rules with embedded font data */
  fontCss?: string;
}

type Field = CardTemplateConfig['frontFields'][number];

// Value with its optional title. Keep in step with client CardPreview.
function fieldContent(field: Field, value: string, showByDefault: boolean): { html: string; plain: string } {
  const title = (field.showLabel ?? showByDefault) && field.label ? `${field.label}: ` : '';
  const titleStyle = field.labelFont ? ` style="font-family:${fontStack(field.labelFont)};"` : '';
  return {
    html: `${title ? `<span class="field-label"${titleStyle}>${escapeHtml(title)}</span>` : ''}${escapeHtml(value)}`,
    plain: title + value,
  };
}

const fieldFont = (field: Field) => (field.font ? `font-family:${fontStack(field.font)};` : '');
const fieldValue = (student: RenderStudentData, field: Field) =>
  isTextKey(field.key) ? (field.text ?? '') : getStudentFieldValue(student, field.key);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type CustomKey = `custom:${string}`;
const isTextKey = (key: string): key is `text:${string}` => key.startsWith('text:');
const isCustomKey = (key: string): key is CustomKey => key.startsWith('custom:');

export function getStudentFieldValue(student: RenderStudentData, key: StudentFieldKey | CustomKey | `text:${string}`): string {
  if (isTextKey(key)) return '';
  if (isCustomKey(key)) return student.customFields?.[key] ?? '';
  switch (key) {
    case 'fullName':
      return [student.firstName, student.lastName].filter(Boolean).join(' ');
    case 'admissionNumber':
      return student.admissionNumber;
    case 'classSection':
      return student.section ? `${student.className} - ${student.section}` : student.className;
    case 'rollNumber':
      return student.rollNumber ?? '';
    case 'dateOfBirth':
      return student.dateOfBirth ? student.dateOfBirth.toISOString().slice(0, 10) : '';
    case 'bloodGroup':
      return student.bloodGroup ?? '';
    case 'academicYear':
      return student.academicYear ?? '';
    case 'className':
      return student.className;
    case 'section':
      return student.section ?? '';
    case 'motherName':
      return student.motherName ?? '';
    case 'panNumber':
      return student.panNumber ?? '';
    case 'guardianName':
      return student.guardianName ?? '';
    case 'emergencyContact':
      return student.emergencyContact ?? '';
    case 'address':
      return student.address ?? '';
  }
}

// Single quotes only: the result is placed inside a double-quoted style attribute
function fontStack(family: string): string {
  if (family.includes(':')) return `'${fontFamilyName(family)}', Arial, sans-serif`;
  if (family === 'serif') return "Georgia, 'Times New Roman', serif";
  if (family === 'mono') return "'SFMono-Regular', Consolas, monospace";
  return "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
}

// Shrinks a long single-line value to its box (0.58em average glyph width). Keep in step with client fitPt
function fitPt(pt: number, text: string, boxMm: number): number {
  return Math.round(Math.min(pt, Math.max(4, boxMm / (text.length * 0.58 * 0.3528))) * 10) / 10;
}

// Keep in step with client photoShapeStyle
function photoShapeCss(shape: CardTemplateConfig['photo']['shape']): string {
  if (shape === 'circle') return 'border-radius:50%;';
  if (shape === 'hexagon') return 'clip-path:polygon(27% 0,73% 0,100% 50%,73% 100%,27% 100%,0 50%);';
  return shape === 'rounded' ? 'border-radius:2.2mm;' : 'border-radius:0;';
}

// Keep these fallback positions in step with client CardPreview
function renderImageCardHtml(template: RenderTemplateData, bgDataUrl: string, inner: string): string {
  const { config, widthMm, heightMm } = template;
  return `
    <div class="id-card" style="width:${widthMm}mm;height:${heightMm}mm;font-family:${fontStack(config.fontFamily)};background-image:url('${bgDataUrl}');background-size:100% 100%;">
      ${inner}
    </div>
  `;
}

function renderImageFrontHtml(student: RenderStudentData, template: RenderTemplateData, bgDataUrl: string): string {
  const { config } = template;
  const { photo } = config;
  const img = student.photoDataUrl
    ? `<img class="student-photo" src="${student.photoDataUrl}" style="object-fit:${photo.objectFit};" alt="Student" />`
    : `<div class="photo-placeholder">NO PHOTO</div>`;
  const photoHtml = `<div class="photo-box" style="position:absolute;left:${photo.xPct ?? 30}%;top:${photo.yPct ?? 22}%;width:${photo.widthMm}mm;height:${photo.heightMm}mm;${photoShapeCss(photo.shape)}">${img}</div>`;

  const fieldsHtml = config.frontFields
    .map((f, i) => {
      let val = f.visible ? fieldValue(student, f) : '';
      if (!val) return '';
      if (f.key === 'dateOfBirth') val = val.split('-').reverse().join('-');
      const x = f.xPct ?? 5;
      const y = f.yPct ?? 58 + i * 6;
      const w = Math.max(5, Math.min(f.wPct ?? 90, 100 - x)); // never past the card edge
      const h = f.hPct === undefined ? undefined : Math.max(2, Math.min(f.hPct, 100 - y));
      // a box with its own height keeps the text size and wraps inside it
      const wrap = h !== undefined ? `white-space:normal;height:${h}%;overflow:hidden;` : f.key === 'address' ? 'white-space:normal;max-height:2.4em;' : '';
      const split = f.labelXPct !== undefined && f.labelYPct !== undefined;
      const content = fieldContent(split ? { ...f, showLabel: false } : f, val, Boolean(config.showFieldLabels));
      const title = (f.showLabel ?? Boolean(config.showFieldLabels)) && f.label ? `${f.label}: ` : '';
      const labelHtml =
        split && title
          ? `<div class="field-line field-label" style="position:absolute;left:${f.labelXPct}%;top:${f.labelYPct}%;max-width:${100 - (f.labelXPct ?? 0)}%;white-space:nowrap;font-size:${f.fontSizePt}pt;font-weight:${f.bold ? 700 : 600};color:${f.color};${f.labelFont ? `font-family:${fontStack(f.labelFont)};` : ''}">${escapeHtml(title)}</div>`
          : '';
      return `${labelHtml}<div class="field-line" style="position:absolute;left:${x}%;top:${y}%;width:${w}%;font-size:${wrap ? f.fontSizePt : fitPt(f.fontSizePt, content.plain, (w / 100) * template.widthMm)}pt;font-weight:${f.bold ? 700 : 400};color:${f.color};text-align:${f.align};${wrap}${fieldFont(f)}">${content.html}</div>`;
    })
    .join('');

  return renderImageCardHtml(template, bgDataUrl, photoHtml + fieldsHtml);
}

function renderCardFrontHtml(
  school: RenderSchoolData,
  student: RenderStudentData,
  template: RenderTemplateData
): string {
  const { config, widthMm, heightMm, orientation } = template;
  if (config.layout === 'IMAGE' && template.frontBgDataUrl) {
    return renderImageFrontHtml(student, template, template.frontBgDataUrl);
  }
  const headerTitle = config.header.titleOverride?.trim() || school.name;
  const bgStyle = template.frontBgDataUrl
    ? `background-image: url('${template.frontBgDataUrl}'); background-size: cover; background-position: center;`
    : `background-color: ${config.frontBgColor};`;

  const logoHtml =
    config.header.showLogo && school.logoDataUrl
      ? `<img class="school-logo" src="${school.logoDataUrl}" alt="Logo" />`
      : '';

  const photoHtml = student.photoDataUrl
    ? `<img class="student-photo" src="${student.photoDataUrl}" style="object-fit: ${config.photo.objectFit};" alt="Student" />`
    : `<div class="photo-placeholder">NO PHOTO</div>`;

  const fieldsHtml = config.frontFields
    .filter((f) => f.visible)
    .map((f) => {
      const val = fieldValue(student, f);
      if (!val) return '';
      const content = fieldContent(f, val, f.key !== 'fullName');
      return `<div class="field-line" style="font-size:${f.fontSizePt}pt;font-weight:${f.bold ? 700 : f.key === 'fullName' ? 500 : 400};color:${f.color};text-align:${f.align};${fieldFont(f)}">${content.html}</div>`;
    })
    .join('');

  const headerDirection =
    config.header.logoPosition === 'right'
      ? 'row-reverse'
      : config.header.logoPosition === 'center'
        ? 'column'
        : 'row';

  return `
    <div class="id-card" style="width:${widthMm}mm;height:${heightMm}mm;border-radius:${config.borderRadiusMm}mm;border:0.3mm solid ${config.borderColor};font-family:${fontStack(config.fontFamily)};${bgStyle}">
      <div class="card-header" style="background:${config.header.backgroundColor};color:${config.header.textColor};border-bottom:0.8mm solid ${config.header.accentColor};flex-direction:${headerDirection};">
        ${logoHtml}
        <div class="header-text" style="text-align:${config.header.logoPosition === 'center' ? 'center' : 'left'};">
          <div class="school-name">${escapeHtml(headerTitle)}</div>
          ${config.header.subtitle ? `<div class="card-subtitle">${escapeHtml(config.header.subtitle)}</div>` : ''}
        </div>
      </div>
      <div class="card-body ${orientation === 'LANDSCAPE' ? 'body-landscape' : 'body-portrait'}" style="padding:${config.paddingMm}mm;">
        <div class="photo-box" style="width:${config.photo.widthMm}mm;height:${config.photo.heightMm}mm;${photoShapeCss(config.photo.shape)}border:0.45mm solid ${config.photo.borderColor};">
          ${photoHtml}
        </div>
        <div class="fields-wrap">
          ${fieldsHtml}
        </div>
      </div>
    </div>
  `;
}

// Large print sheet: 17.6in wide x 11.6in high, 5 rows of cards lying sideways
const SHEET = { widthMm: 17.6 * 25.4, heightMm: 11.6 * 25.4, maxRows: 5, gapMm: 3 };

/** As many columns as fit; cards keep their true size and the gaps shrink to make room. */
export function sheetGrid(widthMm: number, heightMm: number) {
  const cellWidthMm = Math.max(widthMm, heightMm);
  const cellHeightMm = Math.min(widthMm, heightMm);
  const cols = Math.max(1, Math.floor(SHEET.widthMm / cellWidthMm));
  const rows = Math.max(1, Math.min(SHEET.maxRows, Math.floor(SHEET.heightMm / cellHeightMm)));
  // spare space split over the gaps and the two margins, never wider than the normal gap
  const spare = (sheet: number, cell: number, n: number) => (sheet - cell * n) / (n + 1);
  const gap = Math.min(SHEET.gapMm, spare(SHEET.widthMm, cellWidthMm, cols), spare(SHEET.heightMm, cellHeightMm, rows));
  return { cellWidthMm, cellHeightMm, rotate: heightMm > widthMm, cols, rows, gapMm: Math.max(0, Math.floor(gap * 10) / 10) };
}

export async function buildPrintDocumentHtml(params: {
  school: RenderSchoolData;
  template: RenderTemplateData;
  students: RenderStudentData[];
  layoutMode: 'SINGLE_CARD_DUPLEX' | 'A4_GRID_DUPLEX' | 'SHEET_17X11';
  includeCutMarks: boolean;
}): Promise<{ html: string; pageWidthMm: number; pageHeightMm: number; expectedPages: number; rotatePages: boolean }> {
  const { school, template, students, layoutMode, includeCutMarks } = params;

  let pagesHtml = '';
  let pageWidthMm = template.widthMm;
  let pageHeightMm = template.heightMm;
  let expectedPages = 0;
  let rotatePages = false;

  if (layoutMode === 'SINGLE_CARD_DUPLEX') {
    pageWidthMm = template.widthMm;
    pageHeightMm = template.heightMm;
    expectedPages = students.length;

    pagesHtml = students
      .map((student) => `<div class="single-page">${renderCardFrontHtml(school, student, template)}</div>`)
      .join('');
  } else if (layoutMode === 'SHEET_17X11') {
    const grid = sheetGrid(template.widthMm, template.heightMm);
    const perSheet = grid.cols * grid.rows;
    expectedPages = Math.ceil(students.length / perSheet);
    // Chromium clips CSS-rotated content near page edges, so upright cards are laid out on a
    // portrait page that the caller turns anticlockwise, putting each card's header on the left (rotatePages)
    rotatePages = grid.rotate;
    pageWidthMm = grid.rotate ? SHEET.heightMm : SHEET.widthMm;
    pageHeightMm = grid.rotate ? SHEET.widthMm : SHEET.heightMm;
    const [columns, rows] = grid.rotate ? [grid.rows, grid.cols] : [grid.cols, grid.rows];

    pagesHtml = Array.from({ length: expectedPages }, (_, page) => {
      const slots = students
        .slice(page * perSheet, (page + 1) * perSheet)
        .map((st, i) => {
          // row and column on the finished (landscape) sheet, filled left to right
          const row = Math.floor(i / grid.cols);
          const col = i % grid.cols;
          const area = grid.rotate ? `grid-column:${grid.rows - row};grid-row:${col + 1};` : '';
          return `<div class="sheet-slot ${includeCutMarks ? 'cut-marks' : ''}" style="${area}">${renderCardFrontHtml(school, st, template)}</div>`;
        })
        .join('');
      return `<div class="sheet-page"><div style="display:grid;grid-template-columns:repeat(${columns}, ${template.widthMm}mm);grid-template-rows:repeat(${rows}, ${template.heightMm}mm);gap:${grid.gapMm}mm;">${slots}</div></div>`;
    }).join('');
  } else {
    // A4 Portrait (210mm x 297mm) sheet layout
    pageWidthMm = 210;
    pageHeightMm = 297;
    const marginMm = 10;
    const gapMm = 5;
    const usableW = pageWidthMm - marginMm * 2;
    const usableH = pageHeightMm - marginMm * 2;

    const cols = Math.max(1, Math.floor((usableW + gapMm) / (template.widthMm + gapMm)));
    const rows = Math.max(1, Math.floor((usableH + gapMm) / (template.heightMm + gapMm)));
    const perSheet = cols * rows;

    const sheetChunks: RenderStudentData[][] = [];
    for (let i = 0; i < students.length; i += perSheet) {
      sheetChunks.push(students.slice(i, i + perSheet));
    }

    expectedPages = sheetChunks.length;

    pagesHtml = sheetChunks
      .map((chunk) => {
        const frontSlots = Array.from({ length: perSheet }, (_, idx) => {
          const st = chunk[idx];
          if (!st) return `<div class="grid-slot empty"></div>`;
          return `<div class="grid-slot ${includeCutMarks ? 'cut-marks' : ''}">${renderCardFrontHtml(school, st, template)}</div>`;
        }).join('');

        return `
          <div class="a4-page">
            <div class="a4-grid" style="grid-template-columns:repeat(${cols}, ${template.widthMm}mm);gap:${gapMm}mm;">
              ${frontSlots}
            </div>
          </div>
        `;
      })
      .join('');
  }

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  ${template.fontCss ?? ''}
  @page {
    size: ${pageWidthMm}mm ${pageHeightMm}mm;
    margin: 0;
  }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  .single-page {
    width: ${pageWidthMm}mm;
    height: ${pageHeightMm}mm;
    page-break-after: always;
    overflow: hidden;
  }
  .single-page:last-child { page-break-after: auto; }
  .a4-page {
    width: 210mm;
    height: 297mm;
    padding: 10mm;
    page-break-after: always;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    overflow: hidden;
  }
  .a4-page:last-child { page-break-after: auto; }
  .a4-grid {
    display: grid;
    justify-content: center;
    align-content: start;
  }
  .grid-slot {
    position: relative;
    width: ${template.widthMm}mm;
    height: ${template.heightMm}mm;
  }
  .sheet-page {
    width: ${pageWidthMm}mm;
    height: ${pageHeightMm}mm;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    page-break-after: always;
  }
  .sheet-page:last-child { page-break-after: auto; }
  .sheet-slot { position: relative; }
  .sheet-slot.cut-marks::after,
  .grid-slot.cut-marks::before,
  .grid-slot.cut-marks::after {
    content: '';
    position: absolute;
    inset: -1.5mm;
    border: 0.15mm dashed rgba(100, 116, 139, 0.45);
    pointer-events: none;
  }
  .id-card {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    position: relative;
  }
  .card-header {
    padding: 2mm 2.5mm;
    display: flex;
    align-items: center;
    gap: 2mm;
    flex-shrink: 0;
  }
  .school-logo {
    width: 7mm;
    height: 7mm;
    object-fit: contain;
    background: #ffffff;
    border-radius: 1mm;
    padding: 0.4mm;
    flex-shrink: 0;
  }
  .header-text { min-width: 0; flex: 1; }
  .school-name {
    font-size: 7.5pt;
    font-weight: 700;
    line-height: 1.15;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .card-subtitle {
    font-size: 5.5pt;
    letter-spacing: 0.4pt;
    opacity: 0.92;
    margin-top: 0.4mm;
  }
  .card-body {
    flex: 1;
    display: flex;
    overflow: hidden;
    gap: 2mm;
  }
  .body-portrait {
    flex-direction: column;
    align-items: center;
  }
  .body-landscape {
    flex-direction: row;
    align-items: center;
  }
  .photo-box {
    overflow: hidden;
    background: #f1f5f9;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .student-photo {
    width: 100%;
    height: 100%;
    display: block;
  }
  .photo-placeholder {
    font-size: 6pt;
    color: #64748b;
    font-weight: 600;
  }
  .fields-wrap {
    width: 100%;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.9mm;
    overflow: hidden;
  }
  .field-line {
    line-height: 1.2;
    overflow: clip;
    overflow-clip-margin: 0.8mm; /* room for Hindi vowel signs and script flourishes */
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .field-label {
    opacity: 0.72;
    font-weight: 600;
  }
</style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;

  return { html, pageWidthMm, pageHeightMm, expectedPages, rotatePages };
}
