import { Router } from 'express';
import multer from 'multer';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/db/prisma.js';
import {
  assertSchoolAccess,
  requireAuth,
  resolveSchoolScope,
} from '../../lib/permissions/rbac.js';
import { badRequest, conflict, notFound } from '../../lib/errors/http-error.js';
import { paginationSchema, uuidSchema } from '../../lib/validation/common.js';
import { customValuesSchema, mergeCustomValues } from '../card-templates/custom-fields.js';
import { detectVerifiedMimeType, savePrivateFile, storageAdapter } from '../../lib/storage/storage.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { env } from '../../config/env.js';

export const studentsRouter = Router();

studentsRouter.use(requireAuth);

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_PHOTO_SIZE_BYTES },
});

const dateInputSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => {
    if (!val) return null;
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) {
      throw new Error('Invalid date format');
    }
    return d;
  });

const createStudentSchema = z.object({
  schoolId: uuidSchema.optional(),
  admissionNumber: z.string().trim().min(1).max(60),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().max(80).optional().nullable(),
  dateOfBirth: dateInputSchema,
  gender: z.string().trim().max(24).optional().nullable(),
  bloodGroup: z.string().trim().max(12).optional().nullable(),
  className: z.string().trim().min(1).max(40),
  section: z.string().trim().max(24).optional().nullable(),
  rollNumber: z.string().trim().max(32).optional().nullable(),
  academicYear: z.string().trim().max(32).optional().nullable(),
  guardianName: z.string().trim().max(120).optional().nullable(),
  motherName: z.string().trim().max(120).optional().nullable(),
  panNumber: z.string().trim().max(40).optional().nullable(),
  emergencyContact: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(400).optional().nullable(),
  customFields: customValuesSchema.optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
});

const updateStudentSchema = createStudentSchema.omit({ schoolId: true }).partial();

studentsRouter.get('/', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const { page, pageSize } = paginationSchema.parse(req.query);
    const requestedSchoolId =
      typeof req.query.schoolId === 'string'
        ? req.query.schoolId
        : req.header('x-school-id') ?? undefined;

    const scopedSchoolId = resolveSchoolScope(auth, requestedSchoolId);
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const className = typeof req.query.className === 'string' ? req.query.className.trim() : '';
    const section = typeof req.query.section === 'string' ? req.query.section.trim() : '';
    const status =
      req.query.status === 'ACTIVE' || req.query.status === 'INACTIVE'
        ? req.query.status
        : undefined;

    const where: Prisma.StudentWhereInput = {
      ...(scopedSchoolId ? { schoolId: scopedSchoolId } : {}),
      ...(className ? { className } : {}),
      ...(section ? { section } : {}),
      ...(status ? { status } : {}),
      ...(q
        ? {
            OR: [
              { admissionNumber: { contains: q, mode: 'insensitive' } },
              { firstName: { contains: q, mode: 'insensitive' } },
              { lastName: { contains: q, mode: 'insensitive' } },
              { rollNumber: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, students, filterRows] = await Promise.all([
      prisma.student.count({ where }),
      prisma.student.findMany({
        where,
        orderBy: [{ className: 'asc' }, { section: 'asc' }, { firstName: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          school: { select: { id: true, name: true, code: true } },
        },
      }),
      prisma.student.findMany({
        where: scopedSchoolId ? { schoolId: scopedSchoolId } : {},
        select: { className: true, section: true },
        distinct: ['className', 'section'],
      }),
    ]);

    const classes = Array.from(new Set(filterRows.map((r) => r.className))).sort();
    const sections = Array.from(
      new Set(filterRows.map((r) => r.section).filter((v): v is string => Boolean(v)))
    ).sort();

    res.json({
      students,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      filters: { classes, sections },
    });
  } catch (err) {
    next(err);
  }
});

studentsRouter.post('/', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const input = createStudentSchema.parse(req.body);
    const schoolId = resolveSchoolScope(
      auth,
      input.schoolId ?? req.header('x-school-id') ?? undefined,
      { requireForMainAdmin: true }
    )!;

    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school) throw badRequest('School not found');

    const normalizedAdmission = input.admissionNumber.trim();
    const existing = await prisma.student.findUnique({
      where: {
        schoolId_admissionNumber: {
          schoolId,
          admissionNumber: normalizedAdmission,
        },
      },
    });
    if (existing) {
      throw conflict(`Admission number "${normalizedAdmission}" already exists in this school`);
    }

    const student = await prisma.student.create({
      data: {
        schoolId,
        admissionNumber: normalizedAdmission,
        firstName: input.firstName,
        lastName: input.lastName || null,
        dateOfBirth: input.dateOfBirth ?? null,
        gender: input.gender || null,
        bloodGroup: input.bloodGroup || null,
        className: input.className,
        section: input.section || null,
        rollNumber: input.rollNumber || null,
        academicYear: input.academicYear || null,
        guardianName: input.guardianName || null,
        motherName: input.motherName || null,
        panNumber: input.panNumber || null,
        customFields: mergeCustomValues({}, input.customFields ?? {}),
        emergencyContact: input.emergencyContact || null,
        address: input.address || null,
        status: input.status,
        createdById: auth.userId,
        updatedById: auth.userId,
      },
      include: {
        school: { select: { id: true, name: true, code: true } },
      },
    });

    await recordAuditEvent({
      actorUserId: auth.userId,
      schoolId,
      action: 'STUDENT_CREATED',
      entityType: 'Student',
      entityId: student.id,
      metadata: { admissionNumber: student.admissionNumber },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.status(201).json({ student });
  } catch (err) {
    next(err);
  }
});

studentsRouter.get('/:studentId', async (req, res, next) => {
  try {
    const studentId = uuidSchema.parse(req.params.studentId);
    const student = await prisma.student.findUnique({
      where: { id: studentId },
      include: {
        school: {
          select: {
            id: true,
            name: true,
            code: true,
            address: true,
            phone: true,
            email: true,
            logoFileId: true,
            primaryColor: true,
            accentColor: true,
          },
        },
      },
    });
    if (!student) throw notFound('Student not found');
    assertSchoolAccess(req.auth!, student.schoolId);
    res.json({ student });
  } catch (err) {
    next(err);
  }
});

studentsRouter.patch('/:studentId', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const studentId = uuidSchema.parse(req.params.studentId);
    const existing = await prisma.student.findUnique({ where: { id: studentId } });
    if (!existing) throw notFound('Student not found');
    assertSchoolAccess(auth, existing.schoolId);

    const input = updateStudentSchema.parse(req.body);

    if (
      input.admissionNumber &&
      input.admissionNumber.trim() !== existing.admissionNumber
    ) {
      const dup = await prisma.student.findUnique({
        where: {
          schoolId_admissionNumber: {
            schoolId: existing.schoolId,
            admissionNumber: input.admissionNumber.trim(),
          },
        },
      });
      if (dup) {
        throw conflict(`Admission number "${input.admissionNumber.trim()}" already exists in this school`);
      }
    }

    const updated = await prisma.student.update({
      where: { id: studentId },
      data: {
        admissionNumber: input.admissionNumber?.trim(),
        firstName: input.firstName,
        lastName: input.lastName === '' ? null : input.lastName,
        dateOfBirth: input.dateOfBirth,
        gender: input.gender === '' ? null : input.gender,
        bloodGroup: input.bloodGroup === '' ? null : input.bloodGroup,
        className: input.className,
        section: input.section === '' ? null : input.section,
        rollNumber: input.rollNumber === '' ? null : input.rollNumber,
        academicYear: input.academicYear === '' ? null : input.academicYear,
        guardianName: input.guardianName === '' ? null : input.guardianName,
        motherName: input.motherName === '' ? null : input.motherName,
        panNumber: input.panNumber === '' ? null : input.panNumber,
        customFields: input.customFields && mergeCustomValues(existing.customFields, input.customFields),
        emergencyContact: input.emergencyContact === '' ? null : input.emergencyContact,
        address: input.address === '' ? null : input.address,
        status: input.status,
        updatedById: auth.userId,
      },
      include: {
        school: { select: { id: true, name: true, code: true } },
      },
    });

    await recordAuditEvent({
      actorUserId: auth.userId,
      schoolId: existing.schoolId,
      action: 'STUDENT_UPDATED',
      entityType: 'Student',
      entityId: updated.id,
      metadata: { admissionNumber: updated.admissionNumber, status: updated.status },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.json({ student: updated });
  } catch (err) {
    next(err);
  }
});

// Permanently deletes students never used in a card batch; printed ones are deactivated to keep history
studentsRouter.post('/bulk-delete', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const { studentIds } = z.object({ studentIds: z.array(uuidSchema).min(1).max(500) }).parse(req.body);
    const ids = [...new Set(studentIds)];

    const students = await prisma.student.findMany({
      where: { id: { in: ids } },
      include: { photoFile: true, _count: { select: { generationJobs: true } } },
    });
    // all or nothing: one inaccessible id rejects the whole request before anything changes
    students.forEach((s) => assertSchoolAccess(auth, s.schoolId));
    if (students.length !== ids.length) throw notFound('Some selected students no longer exist');

    const printed = students.filter((s) => s._count.generationJobs > 0);
    const unused = students.filter((s) => s._count.generationJobs === 0);
    const photos = unused.flatMap((s) => (s.photoFile ? [s.photoFile] : []));

    await prisma.$transaction([
      prisma.student.deleteMany({ where: { id: { in: unused.map((s) => s.id) } } }),
      prisma.storedFile.deleteMany({ where: { id: { in: photos.map((f) => f.id) } } }),
      prisma.student.updateMany({
        where: { id: { in: printed.map((s) => s.id) } },
        data: { status: 'INACTIVE', updatedById: auth.userId },
      }),
    ]);
    await Promise.all(photos.map((f) => storageAdapter.deleteObject(f.storageKey).catch(() => undefined)));

    for (const s of students) {
      await recordAuditEvent({
        actorUserId: auth.userId,
        schoolId: s.schoolId,
        action: s._count.generationJobs > 0 ? 'STUDENT_DEACTIVATED' : 'STUDENT_DELETED',
        entityType: 'Student',
        entityId: s.id,
        metadata: { admissionNumber: s.admissionNumber },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });
    }

    res.json({ deleted: unused.length, deactivated: printed.length });
  } catch (err) {
    next(err);
  }
});

studentsRouter.delete('/:studentId', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const studentId = uuidSchema.parse(req.params.studentId);
    const existing = await prisma.student.findUnique({ where: { id: studentId } });
    if (!existing) throw notFound('Student not found');
    assertSchoolAccess(auth, existing.schoolId);

    // Soft-deactivate to preserve audit & reprint history
    const deactivated = await prisma.student.update({
      where: { id: studentId },
      data: { status: 'INACTIVE', updatedById: auth.userId },
    });

    await recordAuditEvent({
      actorUserId: auth.userId,
      schoolId: existing.schoolId,
      action: 'STUDENT_DEACTIVATED',
      entityType: 'Student',
      entityId: deactivated.id,
      metadata: { admissionNumber: deactivated.admissionNumber },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.json({ student: deactivated });
  } catch (err) {
    next(err);
  }
});

studentsRouter.post('/:studentId/photo', photoUpload.single('file'), async (req, res, next) => {
  try {
    const auth = req.auth!;
    const studentId = uuidSchema.parse(req.params.studentId);
    const existing = await prisma.student.findUnique({ where: { id: studentId } });
    if (!existing) throw notFound('Student not found');
    assertSchoolAccess(auth, existing.schoolId);

    if (!req.file) {
      throw badRequest('Student photo file is required');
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
      purpose: 'STUDENT_PHOTO',
      schoolId: existing.schoolId,
      uploadedById: auth.userId,
    });

    const updated = await prisma.student.update({
      where: { id: studentId },
      data: { photoFileId: stored.id, updatedById: auth.userId },
    });

    await recordAuditEvent({
      actorUserId: auth.userId,
      schoolId: existing.schoolId,
      action: 'STUDENT_PHOTO_UPLOADED',
      entityType: 'Student',
      entityId: updated.id,
      metadata: { fileId: stored.id },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.json({ student: updated, fileId: stored.id });
  } catch (err) {
    next(err);
  }
});
