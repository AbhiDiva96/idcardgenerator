import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { PDFDocument } from 'pdf-lib';
import { prisma } from '../lib/db/prisma.js';
import { storageAdapter } from '../lib/storage/storage.js';
import { logger } from '../lib/logger/logger.js';
import { buildFontCss } from '../modules/fonts/fonts.js';
import { cardTemplateConfigSchema } from '../modules/card-templates/card-template.schema.js';
import {
  buildPrintDocumentHtml,
  type RenderSchoolData,
  type RenderStudentData,
  type RenderTemplateData,
} from '../modules/card-generation/card-renderer.js';
import { cardFileNames, pngWithDpi, rotatePdfAnticlockwise, splitPdfPages, trimPdfPages, zipFiles } from '../modules/card-generation/card-export.js';

async function loadFileAsDataUrl(fileId: string | null | undefined): Promise<string | null> {
  if (!fileId) return null;
  const file = await prisma.storedFile.findUnique({ where: { id: fileId } });
  if (!file) return null;
  try {
    const buf = await storageAdapter.getObject(file.storageKey);
    return `data:${file.mimeType};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

async function resolveChromiumExecutablePath(): Promise<string | undefined> {
  // Prefer Playwright's default binary; fallback to cached ms-playwright chromium if version differs
  const cacheRoot = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  try {
    const entries = await fs.readdir(cacheRoot);
    for (const entry of entries) {
      if (entry.startsWith('chromium_headless_shell-')) {
        const candidate = path.join(
          cacheRoot,
          entry,
          'chrome-headless-shell-mac-arm64',
          'chrome-headless-shell'
        );
        try {
          await fs.access(candidate);
          return candidate;
        } catch {
          // continue
        }
      }
      if (entry.startsWith('chromium-')) {
        const candidate = path.join(
          cacheRoot,
          entry,
          'chrome-mac-arm64',
          'Google Chrome for Testing.app',
          'Contents',
          'MacOS',
          'Google Chrome for Testing'
        );
        try {
          await fs.access(candidate);
          return candidate;
        } catch {
          // continue
        }
      }
    }
  } catch {
    // ignore if directory missing
  }
  return undefined;
}

async function launchBrowser() {
  const launchOptions: Parameters<typeof chromium.launch>[0] = {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  };

  let browser;
  try {
    browser = await chromium.launch(launchOptions);
  } catch {
    const fallbackExec = await resolveChromiumExecutablePath();
    if (!fallbackExec) {
      throw new Error('Chromium executable unavailable for PDF rendering');
    }
    browser = await chromium.launch({
      ...launchOptions,
      executablePath: fallbackExec,
    });
  }
  return browser;
}

export async function renderHtmlToPdfBuffer(params: {
  html: string;
  pageWidthMm: number;
  pageHeightMm: number;
}): Promise<Buffer> {
  const browser = await launchBrowser();

  try {
    const page = await browser.newPage();
    await page.setContent(params.html, { waitUntil: 'load' });
    await page.evaluate('document.fonts.ready'); // embedded fonts load lazily
    const pdfUint8 = await page.pdf({
      width: `${params.pageWidthMm}mm`,
      height: `${params.pageHeightMm}mm`,
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
    });
    return Buffer.from(pdfUint8);
  } finally {
    await browser.close();
  }
}

const PNG_DPI = 300;

/** Images of each card of a one-card-per-page document, exactly the card size at PNG_DPI. */
export async function renderHtmlToCardPngs(html: string, widthMm: number, heightMm: number): Promise<Buffer[]> {
  const width = Math.round((widthMm / 25.4) * PNG_DPI);
  const height = Math.round((heightMm / 25.4) * PNG_DPI);
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.setContent(html, { waitUntil: 'load' });
    // CSS px are 1/96 in; zooming (not device scaling) keeps the screenshot on whole output pixels
    await page.addStyleTag({ content: `html { zoom: ${PNG_DPI / 96}; } .single-page { display: none; }` });
    await page.evaluate('document.fonts.ready');
    const cards = page.locator('.single-page');
    const pngs: Buffer[] = [];
    for (let i = 0, total = await cards.count(); i < total; i++) {
      const card = cards.nth(i);
      await card.evaluate((el) => (el.style.display = 'block'));
      pngs.push(pngWithDpi(await page.screenshot(), PNG_DPI));
      await card.evaluate((el) => (el.style.display = 'none'));
    }
    return pngs;
  } finally {
    await browser.close();
  }
}

export async function verifyPdfPrintDimensions(params: {
  pdfBuffer: Buffer;
  expectedPages: number;
  expectedWidthMm: number;
  expectedHeightMm: number;
}): Promise<void> {
  if (params.pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Generated output is not a valid PDF document');
  }

  const doc = await PDFDocument.load(params.pdfBuffer);
  const pageCount = doc.getPageCount();
  if (pageCount !== params.expectedPages) {
    throw new Error(`Expected ${params.expectedPages} PDF pages, got ${pageCount}`);
  }

  const firstPage = doc.getPage(0);
  const { width, height } = firstPage.getSize();
  // 1 mm = 2.83464567 pt
  const widthMm = width / 2.83464567;
  const heightMm = height / 2.83464567;

  if (
    Math.abs(widthMm - params.expectedWidthMm) > 2 ||
    Math.abs(heightMm - params.expectedHeightMm) > 2
  ) {
    throw new Error(
      `PDF page dimensions (${widthMm.toFixed(1)}x${heightMm.toFixed(1)}mm) do not match expected (${params.expectedWidthMm}x${params.expectedHeightMm}mm)`
    );
  }
}

export async function processCardGenerationJob(payload: {
  cardGenerationJobId: string;
  correlationId?: string;
}): Promise<void> {
  const job = await prisma.cardGenerationJob.findUnique({
    where: { id: payload.cardGenerationJobId },
    include: {
      school: true,
      template: true,
      students: {
        orderBy: { sortOrder: 'asc' },
        include: { student: true },
      },
    },
  });

  if (!job) {
    logger.warn({ jobId: payload.cardGenerationJobId }, 'Card generation job not found; skipping');
    return;
  }

  // Idempotency: skip if already completed with output
  if (job.status === 'COMPLETED' && job.outputFileId) {
    return;
  }

  await prisma.cardGenerationJob.update({
    where: { id: job.id },
    data: {
      status: 'PROCESSING',
      startedAt: job.startedAt ?? new Date(),
      attempts: { increment: 1 },
      errorMessage: null,
    },
  });

  const isZip = job.layoutMode === 'ZIP_PDF' || job.layoutMode === 'ZIP_PNG';
  const extension = isZip ? 'zip' : 'pdf';
  const mimeType = isZip ? 'application/zip' : 'application/pdf';
  const tempKey = `temp/generated_pdf/${job.schoolId}/${job.id}-${crypto.randomUUID()}.${extension}`;

  try {
    const config = cardTemplateConfigSchema.parse(job.template.configJson);

    const [logoDataUrl, frontBgDataUrl, backBgDataUrl] = await Promise.all([
      loadFileAsDataUrl(job.school.logoFileId),
      loadFileAsDataUrl(job.template.frontBackgroundFileId),
      loadFileAsDataUrl(job.template.backBackgroundFileId),
    ]);

    const schoolData: RenderSchoolData = {
      id: job.school.id,
      name: job.school.name,
      code: job.school.code,
      address: job.school.address,
      phone: job.school.phone,
      email: job.school.email,
      website: job.school.website,
      principalName: job.school.principalName,
      primaryColor: job.school.primaryColor,
      accentColor: job.school.accentColor,
      logoDataUrl,
    };

    const templateData: RenderTemplateData = {
      id: job.template.id,
      name: job.template.name,
      orientation: job.template.orientation,
      widthMm: job.template.widthMm,
      heightMm: job.template.heightMm,
      frontBgDataUrl,
      backBgDataUrl,
      config,
      fontCss: await buildFontCss(
        [config.fontFamily, ...config.frontFields.flatMap((f) => [f.font, f.labelFont])].filter((id): id is string => Boolean(id)),
        { inline: true, schoolId: job.schoolId }
      ),
    };

    const renderStudents: RenderStudentData[] = [];
    for (const item of job.students) {
      const s = item.student;
      const photoDataUrl = await loadFileAsDataUrl(s.photoFileId);
      renderStudents.push({
        id: s.id,
        admissionNumber: s.admissionNumber,
        firstName: s.firstName,
        lastName: s.lastName,
        dateOfBirth: s.dateOfBirth,
        gender: s.gender,
        bloodGroup: s.bloodGroup,
        className: s.className,
        section: s.section,
        rollNumber: s.rollNumber,
        academicYear: s.academicYear,
        guardianName: s.guardianName,
        motherName: s.motherName,
        panNumber: s.panNumber,
        customFields: s.customFields as Record<string, string>,
        emergencyContact: s.emergencyContact,
        address: s.address,
        photoDataUrl,
      });
    }

    const { html, pageWidthMm, pageHeightMm, expectedPages, rotatePages } = await buildPrintDocumentHtml({
      school: schoolData,
      template: templateData,
      students: renderStudents,
      layoutMode: job.layoutMode === 'ZIP_PDF' || job.layoutMode === 'ZIP_PNG' ? 'SINGLE_CARD_DUPLEX' : job.layoutMode,
      includeCutMarks: job.includeCutMarks,
    });

    const renderPdf = async () => {
      const pdf = await renderHtmlToPdfBuffer({ html, pageWidthMm, pageHeightMm });
      await verifyPdfPrintDimensions({ pdfBuffer: pdf, expectedPages, expectedWidthMm: pageWidthMm, expectedHeightMm: pageHeightMm });
      // One card per page: the page must be exactly the card size
      const oneCardPerPage = job.layoutMode !== 'A4_GRID_DUPLEX' && job.layoutMode !== 'SHEET_17X11';
      return oneCardPerPage ? trimPdfPages(pdf, pageWidthMm, pageHeightMm) : pdf;
    };

    const names = cardFileNames(renderStudents);
    let output: Buffer;
    if (job.layoutMode === 'ZIP_PNG') {
      const pngs = await renderHtmlToCardPngs(html, pageWidthMm, pageHeightMm);
      if (pngs.length !== names.length) throw new Error(`Expected ${names.length} card images, got ${pngs.length}`);
      output = await zipFiles(pngs.map((data, i) => ({ name: `${names[i]}.png`, data })));
    } else if (job.layoutMode === 'ZIP_PDF') {
      output = await zipFiles(await splitPdfPages(await renderPdf(), names));
    } else {
      const pdf = await renderPdf();
      output = rotatePages ? await rotatePdfAnticlockwise(pdf) : pdf;
    }

    const finalKey = `generated_pdf/${job.schoolId}/${job.id}-${crypto.randomUUID()}.${extension}`;
    await storageAdapter.putObject(tempKey, output, mimeType);
    await storageAdapter.moveObject(tempKey, finalKey, mimeType);

    const checksumSha256 = crypto.createHash('sha256').update(output).digest('hex');
    const filename = `${job.school.code.toLowerCase()}-idcards-${job.id.slice(0, 8)}.${extension}`;

    const stored = await prisma.storedFile.create({
      data: {
        schoolId: job.schoolId,
        uploadedById: job.requestedById,
        purpose: 'GENERATED_PDF',
        originalName: filename,
        mimeType,
        sizeBytes: output.length,
        storageDriver: storageAdapter.driverName,
        storageKey: finalKey,
        checksumSha256,
      },
    });

    await prisma.cardGenerationJob.update({
      where: { id: job.id },
      data: {
        status: 'COMPLETED',
        processedCards: renderStudents.length,
        outputFileId: stored.id,
        completedAt: new Date(),
      },
    });
  } catch (err) {
    await storageAdapter.deleteObject(tempKey).catch(() => undefined);
    const message = err instanceof Error ? err.message : 'PDF generation failed';
    await prisma.cardGenerationJob.update({
      where: { id: job.id },
      data: {
        status: 'FAILED',
        errorMessage: message,
        completedAt: new Date(),
      },
    });
    throw err;
  }
}
