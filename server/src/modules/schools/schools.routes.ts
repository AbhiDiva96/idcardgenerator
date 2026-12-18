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
  requireRole,
} from '../../lib/permissions/rbac.js';
import { badRequest, conflict, notFound } from '../../lib/errors/http-error.js';
import { hexColorSchema, sanitizeSpreadsheetCell, uuidSchema } from '../../lib/validation/common.js';
import { detectVerifiedMimeType, savePrivateFile } from '../../lib/storage/storage.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { env } from '../../config/env.js';

export const schoolsRouter = Router();

schoolsRouter.use(requireAuth);

const logoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_PHOTO_SIZE_BYTES },
});

const createSchoolSchema = z.object({
  name: z.string().trim().min(2).max(160),
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[a-zA-Z0-9_-]+$/, 'School code may contain only letters, numbers, - and _'),
  address: z.string().trim().max(400).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().email().max(160).optional().nullable().or(z.literal('')),
  website: z.string().trim().max(200).optional().nullable(),
  principalName: z.string().trim().max(120).optional().nullable(),
  primaryColor: hexColorSchema.optional(),
  accentColor: hexColorSchema.optional(),
  isActive: z.boolean().optional(),
});

const updateSchoolSchema = createSchoolSchema.partial();

schoolsRouter.get('/', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const where =
      auth.role === 'MAIN_ADMIN'
        ? {}
        : { id: { in: auth.assignedSchoolIds }, isActive: true };

    const schools = await prisma.school.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        createdBy: { select: { id: true, name: true, role: true } },
        _count: {
          select: {
            students: true,
            cardTemplates: true,
            importJobs: true,
            cardGenerationJobs: true,
          },
        },
      },
    });

    const activeStudentCounts = await prisma.student.groupBy({
      by: ['schoolId'],
      where: {
        schoolId: { in: schools.map((s) => s.id) },
        status: 'ACTIVE',
      },
      _count: { _all: true },
    });
    const activeMap = new Map(activeStudentCounts.map((c) => [c.schoolId, c._count._all]));

    res.json({
      schools: schools.map((s) => ({
        ...s,
        activeStudentCount: activeMap.get(s.id) ?? 0,
      })),
    });
  } catch (err) {
    next(err);
  }
});

schoolsRouter.post('/', requireRole('MAIN_ADMIN', 'VENDOR'), async (req, res, next) => {
  try {
    const input = createSchoolSchema.parse(req.body);
    const code = input.code.toUpperCase();

    const existing = await prisma.school.findUnique({ where: { code } });
    if (existing) {
      throw conflict(`School code "${code}" is already in use`);
    }

    const school = await prisma.school.create({
      data: {
        name: input.name,
        code,
        address: input.address ?? null,
        phone: input.phone ?? null,
        email: input.email || null,
        website: input.website ?? null,
        principalName: input.principalName ?? null,
        primaryColor: input.primaryColor ?? '#1e3a8a',
        accentColor: input.accentColor ?? '#0ea5e9',
        isActive: req.auth!.role === 'MAIN_ADMIN' ? (input.isActive ?? true) : true,
        createdById: req.auth!.userId,
      },
    });

    await recordAuditEvent({
      actorUserId: req.auth!.userId,
      schoolId: school.id,
      action: 'SCHOOL_CREATED',
      entityType: 'School',
      entityId: school.id,
      metadata: { name: school.name, code: school.code },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.status(201).json({ school });
  } catch (err) {
    next(err);
  }
});

schoolsRouter.get('/:schoolId', async (req, res, next) => {
  try {
    const schoolId = uuidSchema.parse(req.params.schoolId);
    assertSchoolAccess(req.auth!, schoolId);

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      include: {
        _count: {
          select: {
            students: true,
            cardTemplates: true,
            importJobs: true,
            cardGenerationJobs: true,
            adminAssignments: true,
          },
        },
      },
    });
    if (!school) {
      throw notFound('School not found');
    }

    const activeStudentCount = await prisma.student.count({
      where: { schoolId, status: 'ACTIVE' },
    });

    res.json({
      school: {
        ...school,
        activeStudentCount,
      },
    });
  } catch (err) {
    next(err);
  }
});

schoolsRouter.patch('/:schoolId', async (req, res, next) => {
  try {
    const schoolId = uuidSchema.parse(req.params.schoolId);
    const auth = req.auth!;
    assertSchoolAccess(auth, schoolId);

    const input = updateSchoolSchema.parse(req.body);
    if (auth.role !== 'MAIN_ADMIN' && (input.isActive !== undefined || input.code !== undefined)) {
      throw badRequest('Only Main Admin can change school code or activation status');
    }

    const existing = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!existing) {
      throw notFound('School not found');
    }

    const nextCode = input.code ? input.code.toUpperCase() : undefined;
    if (nextCode && nextCode !== existing.code) {
      const dup = await prisma.school.findUnique({ where: { code: nextCode } });
      if (dup) {
        throw conflict(`School code "${nextCode}" is already in use`);
      }
    }

    const school = await prisma.school.update({
      where: { id: schoolId },
      data: {
        name: input.name,
        code: nextCode,
        address: input.address,
        phone: input.phone,
        email: input.email === '' ? null : input.email,
        website: input.website,
        principalName: input.principalName,
        primaryColor: input.primaryColor,
        accentColor: input.accentColor,
        isActive: input.isActive,
      },
    });

    await recordAuditEvent({
      actorUserId: auth.userId,
      schoolId: school.id,
      action: 'SCHOOL_UPDATED',
      entityType: 'School',
      entityId: school.id,
      metadata: { isActive: school.isActive },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.json({ school });
  } catch (err) {
    next(err);
  }
});

schoolsRouter.post('/:schoolId/logo', logoUpload.single('file'), async (req, res, next) => {
  try {
    const schoolId = uuidSchema.parse(req.params.schoolId);
    assertSchoolAccess(req.auth!, schoolId);

    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw notFound('School not found');
    }
    if (!req.file) {
      throw badRequest('Logo image file is required');
    }

    const mimeType = detectVerifiedMimeType(req.file.buffer, [
      'image/png',
      'image/jpeg',
      'image/webp',
    ]);

    const stored = await savePrivateFile({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType,
      purpose: 'SCHOOL_LOGO',
      schoolId: school.id,
      uploadedById: req.auth!.userId,
    });

    const updated = await prisma.school.update({
      where: { id: school.id },
      data: { logoFileId: stored.id },
    });

    await recordAuditEvent({
      actorUserId: req.auth!.userId,
      schoolId: school.id,
      action: 'SCHOOL_LOGO_UPLOADED',
      entityType: 'School',
      entityId: school.id,
      metadata: { fileId: stored.id },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.json({ school: updated, fileId: stored.id });
  } catch (err) {
    next(err);
  }
});

schoolsRouter.get('/:schoolId/students/export', denyVendor, async (req, res, next) => {
  try {
    const schoolId = uuidSchema.parse(req.params.schoolId);
    assertSchoolAccess(req.auth!, schoolId);

    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw notFound('School not found');
    }

    const students = await prisma.student.findMany({
      where: { schoolId },
      orderBy: [{ className: 'asc' }, { section: 'asc' }, { admissionNumber: 'asc' }],
    });

    const customFields = await getSchoolCustomFields(schoolId);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'SMS ID Card Platform';
    const sheet = workbook.addWorksheet('Students');

    sheet.columns = [
      { header: 'Admission Number', key: 'admissionNumber', width: 20 },
      { header: 'First Name', key: 'firstName', width: 20 },
      { header: 'Last Name', key: 'lastName', width: 20 },
      { header: 'Class', key: 'className', width: 12 },
      { header: 'Section', key: 'section', width: 12 },
      { header: 'Roll Number', key: 'rollNumber', width: 14 },
      { header: 'Academic Year', key: 'academicYear', width: 16 },
      { header: 'Date of Birth', key: 'dateOfBirth', width: 15 },
      { header: 'Gender', key: 'gender', width: 12 },
      { header: 'Blood Group', key: 'bloodGroup', width: 12 },
      { header: 'Guardian Name', key: 'guardianName', width: 24 },
      { header: 'Mother Name', key: 'motherName', width: 24 },
      { header: 'PAN No', key: 'panNumber', width: 18 },
      { header: 'Emergency Contact', key: 'emergencyContact', width: 20 },
      { header: 'Address', key: 'address', width: 32 },
      { header: 'Photo Uploaded', key: 'hasPhoto', width: 15 },
      { header: 'Status', key: 'status', width: 12 },
      ...customFields.map((f) => ({ header: sanitizeSpreadsheetCell(f.label), key: f.key, width: 22 })),
    ];

    sheet.getRow(1).font = { bold: true };

    for (const s of students) {
      sheet.addRow({
        admissionNumber: sanitizeSpreadsheetCell(s.admissionNumber),
        firstName: sanitizeSpreadsheetCell(s.firstName),
        lastName: sanitizeSpreadsheetCell(s.lastName ?? ''),
        className: sanitizeSpreadsheetCell(s.className),
        section: sanitizeSpreadsheetCell(s.section ?? ''),
        rollNumber: sanitizeSpreadsheetCell(s.rollNumber ?? ''),
        academicYear: sanitizeSpreadsheetCell(s.academicYear ?? ''),
        dateOfBirth: s.dateOfBirth ? s.dateOfBirth.toISOString().slice(0, 10) : '',
        gender: sanitizeSpreadsheetCell(s.gender ?? ''),
        bloodGroup: sanitizeSpreadsheetCell(s.bloodGroup ?? ''),
        guardianName: sanitizeSpreadsheetCell(s.guardianName ?? ''),
        motherName: sanitizeSpreadsheetCell(s.motherName ?? ''),
        panNumber: sanitizeSpreadsheetCell(s.panNumber ?? ''),
        emergencyContact: sanitizeSpreadsheetCell(s.emergencyContact ?? ''),
        address: sanitizeSpreadsheetCell(s.address ?? ''),
        hasPhoto: s.photoFileId ? 'YES' : 'NO',
        status: s.status,
        ...Object.fromEntries(
          customFields.map((f) => [f.key, sanitizeSpreadsheetCell((s.customFields as Record<string, string>)[f.key] ?? '')])
        ),
      });
    }

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    await recordAuditEvent({
      actorUserId: req.auth!.userId,
      schoolId: school.id,
      action: 'SCHOOL_STUDENTS_EXPORTED',
      entityType: 'School',
      entityId: school.id,
      metadata: { exportedCount: students.length },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${school.code.toLowerCase()}-students.xlsx"`
    );
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});
