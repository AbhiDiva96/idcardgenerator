import zlib from 'node:zlib';
import JSZip from 'jszip';
import { degrees, PDFDocument } from 'pdf-lib';

export interface CardFile {
  name: string;
  data: Buffer;
}

/** One file name per student, safe inside a ZIP on any OS and unique even after cleaning. */
export function cardFileNames(students: { admissionNumber: string; firstName: string; lastName: string | null }[]): string[] {
  const used = new Set<string>();
  return students.map((s) => {
    const base =
      [s.admissionNumber, s.firstName, s.lastName]
        .filter(Boolean)
        .join('-')
        .replace(/[^\p{L}\p{M}\p{N}_]+/gu, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80) || 'card';
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base}-${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}

export async function splitPdfPages(pdf: Buffer, names: string[]): Promise<CardFile[]> {
  const source = await PDFDocument.load(pdf);
  const files: CardFile[] = [];
  for (const [i, name] of names.entries()) {
    const doc = await PDFDocument.create();
    const [page] = await doc.copyPages(source, [i]);
    doc.addPage(page);
    files.push({ name: `${name}.pdf`, data: Buffer.from(await doc.save()) });
  }
  return files;
}

/**
 * Cuts every page to exactly the given size, keeping the top-left corner. Chromium rounds page
 * sizes up (57 x 87 mm comes out as 57.15 x 87.12 mm).
 */
export async function trimPdfPages(pdf: Buffer, widthMm: number, heightMm: number): Promise<Buffer> {
  const doc = await PDFDocument.load(pdf);
  const width = (widthMm * 72) / 25.4;
  const height = (heightMm * 72) / 25.4;
  for (const page of doc.getPages()) {
    // PDF y runs upwards, so the box starts below the top edge by the card height
    const y = page.getHeight() - height;
    page.setMediaBox(0, y, width, height);
    page.setCropBox(0, y, width, height);
  }
  return Buffer.from(await doc.save());
}

/** Turns every page 90 degrees anticlockwise (top edge ends up on the left), keeping vector content; the page size is swapped too. */
export async function rotatePdfAnticlockwise(pdf: Buffer): Promise<Buffer> {
  const source = await PDFDocument.load(pdf);
  const doc = await PDFDocument.create();
  for (const page of await doc.embedPdf(source, source.getPageIndices())) {
    doc.addPage([page.height, page.width]).drawPage(page, { x: page.height, y: 0, rotate: degrees(90) });
  }
  return Buffer.from(await doc.save());
}

/**
 * Records the print resolution (pHYs chunk). Without it design software assumes
 * 72/96 DPI and places the card at the wrong physical size.
 */
export function pngWithDpi(png: Buffer, dpi: number): Buffer {
  const perMetre = Math.round(dpi / 0.0254);
  const chunk = Buffer.alloc(21);
  chunk.writeUInt32BE(9, 0);
  chunk.write('pHYs', 4, 'ascii');
  chunk.writeUInt32BE(perMetre, 8);
  chunk.writeUInt32BE(perMetre, 12);
  chunk.writeUInt8(1, 16); // unit: metre
  chunk.writeUInt32BE(zlib.crc32(chunk.subarray(4, 17)), 17);
  const afterHeader = 33; // 8-byte signature + 25-byte IHDR chunk
  return Buffer.concat([png.subarray(0, afterHeader), chunk, png.subarray(afterHeader)]);
}

export async function zipFiles(files: CardFile[]): Promise<Buffer> {
  const zip = new JSZip();
  for (const file of files) zip.file(file.name, file.data);
  // PDFs and PNGs are already compressed
  return zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
}
