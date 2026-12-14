import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { cardFileNames, pngWithDpi, trimPdfPages } from './card-export.js';
import { sheetGrid } from './card-renderer.js';

describe('card exports', () => {
  it('fits 5 rows and 5 columns of sideways cards on the 17.6 x 11.6 in sheet without resizing', () => {
    for (const [w, h] of [[57, 87], [87, 57]]) {
      const grid = sheetGrid(w, h);
      expect(grid).toMatchObject({ rows: 5, cols: 5, cellWidthMm: 87, cellHeightMm: 57, rotate: h > w });
      expect(grid.cols * grid.cellWidthMm + (grid.cols - 1) * grid.gapMm).toBeLessThanOrEqual(447.04);
      expect(grid.rows * grid.cellHeightMm + (grid.rows - 1) * grid.gapMm).toBeLessThanOrEqual(294.64);
    }
  });

  it('keeps file names unique and safe', () => {
    const names = cardFileNames([
      { admissionNumber: 'A/1', firstName: 'Ravi', lastName: null },
      { admissionNumber: 'A-1', firstName: 'ravi', lastName: null },
      { admissionNumber: '2', firstName: 'सीता', lastName: '../x' },
    ]);
    expect(names).toEqual(['A-1-Ravi', 'A-1-ravi-2', '2-सीता-x']);
  });

  it('records 300 DPI in PNG files', () => {
    const png = pngWithDpi(Buffer.alloc(40), 300);
    expect(png.subarray(37, 41).toString('ascii')).toBe('pHYs');
    expect(png.readUInt32BE(41)).toBe(11811);
  });
});

describe('trimPdfPages', () => {
  it('cuts rounded-up pages to the exact card size, keeping the top edge', async () => {
    for (const [w, h] of [[57, 87], [87, 57]]) {
      const source = await PDFDocument.create();
      source.addPage([(w * 72) / 25.4 + 0.5, (h * 72) / 25.4 + 0.5]);
      const trimmed = await PDFDocument.load(await trimPdfPages(Buffer.from(await source.save()), w, h));
      const box = trimmed.getPage(0).getMediaBox();
      expect((box.width * 25.4) / 72).toBeCloseTo(w, 3);
      expect((box.height * 25.4) / 72).toBeCloseTo(h, 3);
      expect(box.y).toBeCloseTo(0.5, 3);
    }
  });
});
