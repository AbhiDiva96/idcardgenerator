import ExcelJS from 'exceljs';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { customValuesSchema, getSchoolCustomFields, mergeCustomValues } from '../modules/card-templates/custom-fields.js';
import { prisma } from '../lib/db/prisma.js';
import { storageAdapter } from '../lib/storage/storage.js';
import { logger } from '../lib/logger/logger.js';
import { env } from '../config/env.js';
import { IMPORT_MAX_ATTEMPTS } from '../modules/imports/imports.constants.js';

const HEADER_ALIASES: Record<string, string> = {
  admissionnumber: 'admissionNumber',
  admissionno: 'admissionNumber',
  admno: 'admissionNumber',
  admission_number: 'admissionNumber',
  firstname: 'firstName',
  first_name: 'firstName',
  name: 'firstName',
  studentname: 'firstName',
  lastname: 'lastName',
  last_name: 'lastName',
  classname: 'className',
  class: 'className',
  grade: 'className',
  class_name: 'className',
  section: 'section',
  rollnumber: 'rollNumber',
  rollno: 'rollNumber',
  roll_number: 'rollNumber',
  academicyear: 'academicYear',
  academic_year: 'academicYear',
  session: 'academicYear',
  dateofbirth: 'dateOfBirth',
  dob: 'dateOfBirth',
  date_of_birth: 'dateOfBirth',
  gender: 'gender',
  bloodgroup: 'bloodGroup',
  blood_group: 'bloodGroup',
  guardianname: 'guardianName',
  guardian: 'guardianName',
  fathername: 'guardianName',
  parentname: 'guardianName',
  guardian_name: 'guardianName',
  mothername: 'motherName',
  mother: 'motherName',
  mother_name: 'motherName',
  pannumber: 'panNumber',
  panno: 'panNumber',
  pan: 'panNumber',
  pan_number: 'panNumber',
  emergencycontact: 'emergencyContact',
  phone: 'emergencyContact',
  mobile: 'emergencyContact',
  contact: 'emergencyContact',
  emergency_contact: 'emergencyContact',
  address: 'address',
};

function normalizeHeaderKey(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  return HEADER_ALIASES[cleaned] ?? raw.trim();
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'object') {
    if ('text' in val && typeof val.text === 'string') return val.text.trim();
    if ('result' in val && val.result !== undefined) return String(val.result).trim();
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text).join('').trim();
    }
  }
  return String(val).trim();
}

function parseFlexibleDate(raw: string): Date | null {
  if (!raw) return null;
  // Support YYYY-MM-DD and DD/MM/YYYY or DD-MM-YYYY
  const ddmmyyyy = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (ddmmyyyy) {
    const [, dd, mm, yyyy] = ddmmyyyy;
    const d = new Date(`${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid dateOfBirth "${raw}" (use YYYY-MM-DD)`);
  }
  return parsed;
}

const rowSchema = z.object({
  admissionNumber: z.string().trim().min(1, 'admissionNumber is required').max(60),
  firstName: z.string().trim().min(1, 'firstName is required').max(80),
  lastName: z.string().trim().max(80).optional().default(''),
  className: z.string().trim().min(1, 'className is required').max(40),
  section: z.string().trim().max(24).optional().default(''),
  rollNumber: z.string().trim().max(32).optional().default(''),
  academicYear: z.string().trim().max(32).optional().default(''),
  dateOfBirth: z.string().trim().optional().default(''),
  gender: z.string().trim().max(24).optional().default(''),
  bloodGroup: z.string().trim().max(12).optional().default(''),
  guardianName: z.string().trim().max(120).optional().default(''),
  motherName: z.string().trim().max(120).optional().default(''),
  panNumber: z.string().trim().max(40).optional().default(''),
  emergencyContact: z.string().trim().max(40).optional().default(''),
  address: z.string().trim().max(400).optional().default(''),
});

/** The spreadsheet is only a hand-off to the worker: once the rows are in the database it is deleted. */
async function discardUpload(storageKey: string): Promise<void> {
  await storageAdapter.deleteObject(storageKey);
}

export async function processImportJob(payload: {
  importJobId: string;
  correlationId?: string;
}): Promise<void> {
  const job = await prisma.importJob.findUnique({
    where: { id: payload.importJobId },
    include: { originalFile: true },
  });

  if (!job) {
    logger.warn({ importJobId: payload.importJobId }, 'Import job not found; skipping');
    return;
  }

  // Idempotency: if already completed, skip on duplicate delivery
  if (job.status === 'COMPLETED' || job.status === 'COMPLETED_WITH_ERRORS') {
    return;
  }

  await prisma.importJob.update({
    where: { id: job.id },
    data: {
      status: 'PROCESSING',
      startedAt: job.startedAt ?? new Date(),
      attempts: { increment: 1 },
      errorMessage: null,
    },
  });

  // Clear previous errors if retrying after a transient crash
  await prisma.importRowError.deleteMany({ where: { importJobId: job.id } });

  try {
    const buffer = await storageAdapter.getObject(job.originalFile.storageKey);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw new Error('Excel workbook has no worksheet');
    }

    const customFields = await getSchoolCustomFields(job.schoolId);
    const headerRow = sheet.getRow(1);
    const colToField = new Map<number, string>();
    headerRow.eachCell((cell, colNumber) => {
      const header = cellToString(cell.value);
      const custom = customFields.find(
        (f) => f.label.toLowerCase() === header.toLowerCase() || f.key === header.toLowerCase()
      );
      const normalized = custom?.key ?? normalizeHeaderKey(header);
      if (normalized) {
        colToField.set(colNumber, normalized);
      }
    });

    const fieldValues = new Set(colToField.values());
    if (!fieldValues.has('admissionNumber') || !fieldValues.has('firstName') || !fieldValues.has('className')) {
      throw new Error(
        'Missing required header columns. Required: admissionNumber, firstName, className'
      );
    }

    interface ParsedRow {
      rowNumber: number;
      raw: Record<string, string>;
    }

    const allRows: ParsedRow[] = [];
    for (let r = 2; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const raw: Record<string, string> = {};
      let hasAnyValue = false;
      colToField.forEach((field, colNum) => {
        const str = cellToString(row.getCell(colNum).value);
        if (str) hasAnyValue = true;
        raw[field] = str;
      });
      if (hasAnyValue) {
        allRows.push({ rowNumber: r, raw });
      }
    }

    await prisma.importJob.update({
      where: { id: job.id },
      data: { totalRows: allRows.length },
    });

    const seenInFile = new Set<string>();
    let processedRows = 0;
    let successCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    const batchSize = env.IMPORT_BATCH_SIZE;
    for (let i = 0; i < allRows.length; i += batchSize) {
      const batch = allRows.slice(i, i + batchSize);
      const pendingErrors: Prisma.ImportRowErrorCreateManyInput[] = [];
      const validRows: Array<{
        rowNumber: number;
        raw: Record<string, string>;
        data: z.infer<typeof rowSchema> & { parsedDob: Date | null };
        customValues: Record<string, string>;
      }> = [];

      for (const item of batch) {
        processedRows++;
        const validated = rowSchema.safeParse(item.raw);
        if (!validated.success) {
          const firstIssue = validated.error.issues[0];
          errorCount++;
          pendingErrors.push({
            importJobId: job.id,
            rowNumber: item.rowNumber,
            admissionNumber: item.raw.admissionNumber || null,
            field: firstIssue?.path.join('.') || null,
            errorType: 'VALIDATION',
            message: firstIssue?.message ?? 'Row validation failed',
            rawDataJson: item.raw as Prisma.InputJsonValue,
          });
          continue;
        }

        let parsedDob: Date | null = null;
        try {
          parsedDob = parseFlexibleDate(validated.data.dateOfBirth);
        } catch (dobErr) {
          errorCount++;
          pendingErrors.push({
            importJobId: job.id,
            rowNumber: item.rowNumber,
            admissionNumber: validated.data.admissionNumber,
            field: 'dateOfBirth',
            errorType: 'VALIDATION',
            message: dobErr instanceof Error ? dobErr.message : 'Invalid dateOfBirth',
            rawDataJson: item.raw as Prisma.InputJsonValue,
          });
          continue;
        }

        const custom = customValuesSchema.safeParse(
          Object.fromEntries(customFields.map((f) => [f.key, item.raw[f.key] ?? '']).filter(([, v]) => v !== ''))
        );
        if (!custom.success) {
          errorCount++;
          pendingErrors.push({
            importJobId: job.id,
            rowNumber: item.rowNumber,
            admissionNumber: validated.data.admissionNumber,
            field: String(custom.error.issues[0]?.path[0] ?? 'customFields'),
            errorType: 'VALIDATION',
            message: custom.error.issues[0]?.message ?? 'Invalid value',
            rawDataJson: item.raw as Prisma.InputJsonValue,
          });
          continue;
        }

        const admKey = validated.data.admissionNumber.toUpperCase();
        if (seenInFile.has(admKey)) {
          skippedCount++;
          errorCount++;
          pendingErrors.push({
            importJobId: job.id,
            rowNumber: item.rowNumber,
            admissionNumber: validated.data.admissionNumber,
            field: 'admissionNumber',
            errorType: 'DUPLICATE_IN_FILE',
            message: `Duplicate admission number "${validated.data.admissionNumber}" within uploaded file`,
            rawDataJson: item.raw as Prisma.InputJsonValue,
          });
          continue;
        }
        seenInFile.add(admKey);

        validRows.push({
          rowNumber: item.rowNumber,
          raw: item.raw,
          data: { ...validated.data, parsedDob },
          customValues: custom.data,
        });
      }

      if (validRows.length > 0) {
        const admNumbers = validRows.map((v) => v.data.admissionNumber);
        const existingStudents = await prisma.student.findMany({
          where: {
            schoolId: job.schoolId,
            admissionNumber: { in: admNumbers },
          },
          select: { id: true, admissionNumber: true, customFields: true },
        });
        const existingMap = new Map(
          existingStudents.map((s) => [s.admissionNumber, s])
        );

        for (const item of validRows) {
          const existing = existingMap.get(item.data.admissionNumber);
          const existingId = existing?.id;

          if (existingId && job.duplicateMode === 'SKIP') {
            skippedCount++;
            errorCount++;
            pendingErrors.push({
              importJobId: job.id,
              rowNumber: item.rowNumber,
              admissionNumber: item.data.admissionNumber,
              field: 'admissionNumber',
              errorType: 'DUPLICATE_IN_DB',
              message: `Student with admission number "${item.data.admissionNumber}" already exists in this school`,
              rawDataJson: item.raw as Prisma.InputJsonValue,
            });
            continue;
          }

          try {
            if (existingId && job.duplicateMode === 'UPDATE') {
              await prisma.student.update({
                where: { id: existingId },
                data: {
                  firstName: item.data.firstName,
                  lastName: item.data.lastName || null,
                  className: item.data.className,
                  section: item.data.section || null,
                  rollNumber: item.data.rollNumber || null,
                  academicYear: item.data.academicYear || null,
                  dateOfBirth: item.data.parsedDob,
                  gender: item.data.gender || null,
                  bloodGroup: item.data.bloodGroup || null,
                  guardianName: item.data.guardianName || null,
                  motherName: item.data.motherName || null,
                  panNumber: item.data.panNumber || null,
                  emergencyContact: item.data.emergencyContact || null,
                  address: item.data.address || null,
                  customFields: mergeCustomValues(existing?.customFields, item.customValues),
                  updatedById: job.uploadedById,
                },
              });
              successCount++;
            } else {
              await prisma.student.create({
                data: {
                  schoolId: job.schoolId,
                  admissionNumber: item.data.admissionNumber,
                  firstName: item.data.firstName,
                  lastName: item.data.lastName || null,
                  className: item.data.className,
                  section: item.data.section || null,
                  rollNumber: item.data.rollNumber || null,
                  academicYear: item.data.academicYear || null,
                  dateOfBirth: item.data.parsedDob,
                  gender: item.data.gender || null,
                  bloodGroup: item.data.bloodGroup || null,
                  guardianName: item.data.guardianName || null,
                  motherName: item.data.motherName || null,
                  panNumber: item.data.panNumber || null,
                  emergencyContact: item.data.emergencyContact || null,
                  address: item.data.address || null,
                  customFields: item.customValues,
                  status: 'ACTIVE',
                  createdById: job.uploadedById,
                  updatedById: job.uploadedById,
                },
              });
              successCount++;
            }
          } catch (dbErr: any) {
            if (dbErr?.code === 'P2002') {
              skippedCount++;
              errorCount++;
              pendingErrors.push({
                importJobId: job.id,
                rowNumber: item.rowNumber,
                admissionNumber: item.data.admissionNumber,
                field: 'admissionNumber',
                errorType: 'DUPLICATE_IN_DB',
                message: `Concurrent duplicate admission number "${item.data.admissionNumber}"`,
                rawDataJson: item.raw as Prisma.InputJsonValue,
              });
            } else {
              errorCount++;
              pendingErrors.push({
                importJobId: job.id,
                rowNumber: item.rowNumber,
                admissionNumber: item.data.admissionNumber,
                field: null,
                errorType: 'SYSTEM',
                message: dbErr instanceof Error ? dbErr.message : 'Database insert failed',
                rawDataJson: item.raw as Prisma.InputJsonValue,
              });
            }
          }
        }
      }

      if (pendingErrors.length > 0) {
        await prisma.importRowError.createMany({ data: pendingErrors });
      }

      await prisma.importJob.update({
        where: { id: job.id },
        data: {
          processedRows,
          successCount,
          skippedCount,
          errorCount,
        },
      });
    }

    await prisma.importJob.update({
      where: { id: job.id },
      data: {
        status: errorCount > 0 ? 'COMPLETED_WITH_ERRORS' : 'COMPLETED',
        completedAt: new Date(),
      },
    });
    await discardUpload(job.originalFile.storageKey);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Import job failed';
    await prisma.importJob.update({
      where: { id: job.id },
      data: {
        status: 'FAILED',
        errorMessage: message,
        completedAt: new Date(),
      },
    });
    // Keep the file while the queue can still retry, then drop it
    if (job.attempts + 1 >= IMPORT_MAX_ATTEMPTS) await discardUpload(job.originalFile.storageKey);
    throw err;
  }
}
