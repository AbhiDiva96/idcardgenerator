import { getSchoolCustomFields } from '../card-templates/custom-fields.js';
import { Router } from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { prisma } from '../../lib/db/prisma.js';
import {
  assertSchoolAccess,
  denyVendor,
  requireAuth,
  resolveSchoolScope,
} from '../../lib/permissions/rbac.js';
import { badRequest, forbidden, notFound } from '../../lib/errors/http-error.js';
import { sanitizeSpreadsheetCell, uuidSchema } from '../../lib/validation/common.js';
import { detectVerifiedMimeType, savePrivateFile } from '../../lib/storage/storage.js';
import { enqueueJob } from '../../lib/queue/queue.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { env } from '../../config/env.js';
import { IMPORT_MAX_ATTEMPTS } from './imports.constants.js';

export const importsRouter = Router();

importsRouter.use(requireAuth);

const xlsxUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_IMPORT_SIZE_BYTES },
});

const uploadImportBodySchema = z.object({
  schoolId: uuidSchema.optional(),
  templateId: uuidSchema.optional(),
  duplicateMode: z.enum(['SKIP', 'UPDATE']).default('SKIP'),
});

importsRouter.get('/import-template', async (req, res, next) => {
  try {
    const requested = typeof req.query.schoolId === 'string' ? uuidSchema.parse(req.query.schoolId) : undefined;
    const schoolId = resolveSchoolScope(req.auth!, requested) ?? null;
    const customFields = await getSchoolCustomFields(schoolId);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'IdCard by avcreation';

    const sheet = workbook.addWorksheet('Students');
    sheet.columns = [
      { header: 'admissionNumber', key: 'admissionNumber', width: 20 },
      { header: 'firstName', key: 'firstName', width: 18 },
      { header: 'lastName', key: 'lastName', width: 18 },
      { header: 'className', key: 'className', width: 14 },
      { header: 'section', key: 'section', width: 12 },
      { header: 'rollNumber', key: 'rollNumber', width: 14 },
      { header: 'academicYear', key: 'academicYear', width: 15 },
      { header: 'dateOfBirth', key: 'dateOfBirth', width: 15 },
      { header: 'gender', key: 'gender', width: 12 },
      { header: 'bloodGroup', key: 'bloodGroup', width: 12 },
      { header: 'guardianName', key: 'guardianName', width: 22 },
      { header: 'motherName', key: 'motherName', width: 22 },
      { header: 'panNumber', key: 'panNumber', width: 18 },
      { header: 'emergencyContact', key: 'emergencyContact', width: 18 },
      { header: 'address', key: 'address', width: 32 },
    ];
    sheet.getRow(1).font = { bold: true };
    sheet.addRow({
      admissionNumber: 'ADM-2026-001',
      firstName: 'Aarav',
      lastName: 'Sharma',
      className: '10',
      section: 'A',
      rollNumber: '12',
      academicYear: '2026-27',
      dateOfBirth: '2011-05-14',
      gender: 'Male',
      bloodGroup: 'O+',
      guardianName: 'Rajesh Sharma',
      motherName: 'Sunita Sharma',
      panNumber: '12345678901',
      emergencyContact: '+91-9876543210',
      address: '42 Green Park Avenue, New Delhi',
    });

    const guide = workbook.addWorksheet('Instructions');
    guide.addRow(['Field', 'Required', 'Notes']);
    guide.getRow(1).font = { bold: true };
    guide.addRow(['admissionNumber', 'Yes', 'Unique per school. Duplicates are skipped by default.']);
    guide.addRow(['firstName', 'Yes', 'Student first name']);
    guide.addRow(['lastName', 'No', 'Student last name']);
    guide.addRow(['className', 'Yes', 'Class or Grade (e.g. 10, VIII, KG)']);
    guide.addRow(['section', 'No', 'Section (e.g. A, B)']);
    guide.addRow(['rollNumber', 'No', 'Roll number']);
    guide.addRow(['academicYear', 'No', 'e.g. 2026-27']);
    guide.addRow(['dateOfBirth', 'No', 'YYYY-MM-DD format recommended']);
    guide.addRow(['gender', 'No', 'Male / Female / Other']);
    guide.addRow(['bloodGroup', 'No', 'e.g. O+, A+, B-']);
    guide.addRow(['guardianName', 'No', 'Father or guardian name']);
    guide.addRow(['motherName', 'No', 'Mother name']);
    guide.addRow(['panNumber', 'No', 'Student PAN number']);
    guide.addRow(['emergencyContact', 'No', 'Phone number for card back']);
    guide.addRow(['address', 'No', 'Residential address']);

    for (const f of customFields) {
      const column = sheet.getColumn(sheet.columnCount + 1);
      column.width = 22;
      sheet.getRow(1).getCell(column.number).value = sanitizeSpreadsheetCell(f.label);
      guide.addRow([sanitizeSpreadsheetCell(f.label), 'No', 'Extra detail printed on your card']);
    }

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="student-import-template.xlsx"'
    );
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

importsRouter.get('/imports', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const requestedSchoolId =
      typeof req.query.schoolId === 'string'
        ? req.query.schoolId
        : req.header('x-school-id') ?? undefined;
    const schoolId = resolveSchoolScope(auth, requestedSchoolId);

    const jobs = await prisma.importJob.findMany({
      where: schoolId ? { schoolId } : {},
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        school: { select: { id: true, name: true, code: true } },
        template: { select: { id: true, name: true, orientation: true } },
        uploadedBy: { select: { id: true, name: true, email: true } },
        originalFile: { select: { id: true, originalName: true, sizeBytes: true } },
      },
    });

    res.json({ jobs });
  } catch (err) {
    next(err);
  }
});

importsRouter.post('/imports', xlsxUpload.single('file'), async (req, res, next) => {
  try {
    const auth = req.auth!;
    const body = uploadImportBodySchema.parse(req.body);
    const schoolId = resolveSchoolScope(
      auth,
      body.schoolId ?? req.header('x-school-id') ?? undefined,
      { requireForMainAdmin: true }
    )!;

    if (!req.file) {
      throw badRequest('An .xlsx Excel file is required');
    }

    const ext = req.file.originalname.toLowerCase();
    if (!ext.endsWith('.xlsx')) {
      throw badRequest('Only .xlsx Excel files are supported');
    }

    const verifiedMime = detectVerifiedMimeType(req.file.buffer, [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ]);

    // Validate selected card template if provided
    let templateId: string | null = null;
    if (body.templateId) {
      const template = await prisma.cardTemplate.findUnique({
        where: { id: body.templateId },
      });
      if (!template || !template.isActive) {
        throw badRequest('Selected ID card template is invalid or inactive');
      }
      if (template.schoolId && template.schoolId !== schoolId) {
        throw forbidden('Selected ID card template belongs to another school');
      }
      templateId = template.id;
    }

    // Quick workbook structure check before queuing
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(req.file.buffer as unknown as ArrayBuffer);
    } catch {
      throw badRequest('Unable to read .xlsx workbook. Ensure the file is a valid Excel file.');
    }
    const sheet = workbook.worksheets[0];
    if (!sheet || sheet.rowCount < 2) {
      throw badRequest('Workbook must contain a header row and at least one student row');
    }

    const stored = await savePrivateFile({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: verifiedMime,
      purpose: 'IMPORT_XLSX',
      schoolId,
      uploadedById: auth.userId,
    });

    const job = await prisma.importJob.create({
      data: {
        schoolId,
        templateId,
        uploadedById: auth.userId,
        originalFileId: stored.id,
        status: 'QUEUED',
        duplicateMode: body.duplicateMode,
        totalRows: Math.max(0, sheet.rowCount - 1),
      },
      include: {
        school: { select: { id: true, name: true, code: true } },
        template: { select: { id: true, name: true, orientation: true } },
        originalFile: { select: { id: true, originalName: true, sizeBytes: true } },
      },
    });

    await enqueueJob(
      'student-imports',
      { importJobId: job.id, correlationId: req.correlationId },
      { maxAttempts: IMPORT_MAX_ATTEMPTS }
    );

    await recordAuditEvent({
      actorUserId: auth.userId,
      schoolId,
      action: 'STUDENT_IMPORT_QUEUED',
      entityType: 'ImportJob',
      entityId: job.id,
      metadata: {
        filename: stored.originalName,
        templateId,
        duplicateMode: body.duplicateMode,
      },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.status(202).json({ job });
  } catch (err) {
    next(err);
  }
});

importsRouter.get('/imports/:jobId', async (req, res, next) => {
  try {
    const jobId = uuidSchema.parse(req.params.jobId);
    const job = await prisma.importJob.findUnique({
      where: { id: jobId },
      include: {
        school: { select: { id: true, name: true, code: true } },
        template: { select: { id: true, name: true, orientation: true } },
        uploadedBy: { select: { id: true, name: true, email: true } },
        originalFile: { select: { id: true, originalName: true, sizeBytes: true } },
        rowErrors: {
          orderBy: { rowNumber: 'asc' },
          take: 200,
        },
      },
    });
    if (!job) throw notFound('Import job not found');
    assertSchoolAccess(req.auth!, job.schoolId);

    res.json({ job });
  } catch (err) {
    next(err);
  }
});

importsRouter.get('/imports/:jobId/errors', denyVendor, async (req, res, next) => {
  try {
    const jobId = uuidSchema.parse(req.params.jobId);
    const job = await prisma.importJob.findUnique({
      where: { id: jobId },
      include: {
        rowErrors: { orderBy: { rowNumber: 'asc' } },
      },
    });
    if (!job) throw notFound('Import job not found');
    assertSchoolAccess(req.auth!, job.schoolId);

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Import Errors');
    sheet.columns = [
      { header: 'Row Number', key: 'rowNumber', width: 14 },
      { header: 'Admission Number', key: 'admissionNumber', width: 20 },
      { header: 'Error Type', key: 'errorType', width: 20 },
      { header: 'Field', key: 'field', width: 18 },
      { header: 'Reason', key: 'message', width: 48 },
    ];
    sheet.getRow(1).font = { bold: true };

    for (const errRow of job.rowErrors) {
      sheet.addRow({
        rowNumber: errRow.rowNumber,
        admissionNumber: sanitizeSpreadsheetCell(errRow.admissionNumber ?? ''),
        errorType: errRow.errorType,
        field: sanitizeSpreadsheetCell(errRow.field ?? ''),
        message: sanitizeSpreadsheetCell(errRow.message),
      });
    }

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="import-errors-${job.id.slice(0, 8)}.xlsx"`
    );
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});
