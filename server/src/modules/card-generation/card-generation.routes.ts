import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/db/prisma.js';
import {
  assertSchoolAccess,
  requireAuth, requireRole,
  resolveSchoolScope,
} from '../../lib/permissions/rbac.js';
import { badRequest, forbidden, notFound } from '../../lib/errors/http-error.js';
import { uuidSchema } from '../../lib/validation/common.js';
import { enqueueJob } from '../../lib/queue/queue.js';
import { storageAdapter } from '../../lib/storage/storage.js';
import { recordAuditEvent } from '../audit/audit.service.js';

export const cardGenerationRouter = Router();

// Card PDFs are produced and downloaded by the main admin only; schools supply student data and photos
cardGenerationRouter.use(requireAuth, requireRole('MAIN_ADMIN'));

const createJobSchema = z.object({
  schoolId: uuidSchema.optional(),
  templateId: uuidSchema,
  studentIds: z.array(uuidSchema).min(1, 'Select at least one student').max(500),
  layoutMode: z.enum(['SINGLE_CARD_DUPLEX', 'A4_GRID_DUPLEX', 'SHEET_17X11', 'ZIP_PDF', 'ZIP_PNG']).default('A4_GRID_DUPLEX'),
  includeCutMarks: z.boolean().default(true),
});

cardGenerationRouter.get('/', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const requestedSchoolId =
      typeof req.query.schoolId === 'string'
        ? req.query.schoolId
        : req.header('x-school-id') ?? undefined;
    const schoolId = resolveSchoolScope(auth, requestedSchoolId);

    const jobs = await prisma.cardGenerationJob.findMany({
      where: schoolId ? { schoolId } : {},
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        school: { select: { id: true, name: true, code: true } },
        template: { select: { id: true, name: true, orientation: true, widthMm: true, heightMm: true } },
        requestedBy: { select: { id: true, name: true, email: true } },
        outputFile: { select: { id: true, originalName: true, sizeBytes: true } },
      },
    });

    res.json({ jobs });
  } catch (err) {
    next(err);
  }
});

cardGenerationRouter.post('/', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const input = createJobSchema.parse(req.body);
    const schoolId = resolveSchoolScope(
      auth,
      input.schoolId ?? req.header('x-school-id') ?? undefined,
      { requireForMainAdmin: true }
    )!;

    const template = await prisma.cardTemplate.findUnique({ where: { id: input.templateId } });
    if (!template || !template.isActive) {
      throw badRequest('Selected card template is invalid or inactive');
    }
    if (template.schoolId && template.schoolId !== schoolId) {
      throw forbidden('Selected card template does not belong to this school');
    }

    const uniqueStudentIds = Array.from(new Set(input.studentIds));
    const students = await prisma.student.findMany({
      where: {
        id: { in: uniqueStudentIds },
        schoolId,
      },
      select: { id: true },
    });

    if (students.length !== uniqueStudentIds.length) {
      throw forbidden('One or more selected students do not exist or belong to another school');
    }

    const job = await prisma.cardGenerationJob.create({
      data: {
        schoolId,
        templateId: template.id,
        requestedById: auth.userId,
        status: 'QUEUED',
        layoutMode: input.layoutMode,
        includeCutMarks: input.includeCutMarks,
        totalCards: uniqueStudentIds.length,
        students: {
          create: uniqueStudentIds.map((studentId, index) => ({
            studentId,
            sortOrder: index,
          })),
        },
      },
      include: {
        school: { select: { id: true, name: true, code: true } },
        template: { select: { id: true, name: true, orientation: true, widthMm: true, heightMm: true } },
        requestedBy: { select: { id: true, name: true, email: true } },
      },
    });

    await enqueueJob('card-generation', {
      cardGenerationJobId: job.id,
      correlationId: req.correlationId,
    });

    await recordAuditEvent({
      actorUserId: auth.userId,
      schoolId,
      action: 'CARD_GENERATION_QUEUED',
      entityType: 'CardGenerationJob',
      entityId: job.id,
      metadata: {
        templateId: template.id,
        totalCards: uniqueStudentIds.length,
        layoutMode: input.layoutMode,
      },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.status(202).json({ job });
  } catch (err) {
    next(err);
  }
});

cardGenerationRouter.get('/:jobId', async (req, res, next) => {
  try {
    const jobId = uuidSchema.parse(req.params.jobId);
    const job = await prisma.cardGenerationJob.findUnique({
      where: { id: jobId },
      include: {
        school: { select: { id: true, name: true, code: true } },
        template: { select: { id: true, name: true, orientation: true, widthMm: true, heightMm: true } },
        requestedBy: { select: { id: true, name: true, email: true } },
        outputFile: { select: { id: true, originalName: true, sizeBytes: true } },
      },
    });
    if (!job) throw notFound('Card generation job not found');
    assertSchoolAccess(req.auth!, job.schoolId);

    res.json({ job });
  } catch (err) {
    next(err);
  }
});

cardGenerationRouter.post('/:jobId/retry', async (req, res, next) => {
  try {
    const jobId = uuidSchema.parse(req.params.jobId);
    const job = await prisma.cardGenerationJob.findUnique({ where: { id: jobId } });
    if (!job) throw notFound('Card generation job not found');
    assertSchoolAccess(req.auth!, job.schoolId);

    if (job.status !== 'FAILED') {
      throw badRequest('Only failed card generation jobs can be retried');
    }

    const updated = await prisma.cardGenerationJob.update({
      where: { id: job.id },
      data: { status: 'QUEUED', errorMessage: null },
    });

    await enqueueJob('card-generation', {
      cardGenerationJobId: job.id,
      correlationId: req.correlationId,
    });

    res.json({ job: updated });
  } catch (err) {
    next(err);
  }
});

cardGenerationRouter.get('/:jobId/download', async (req, res, next) => {
  try {
    const jobId = uuidSchema.parse(req.params.jobId);
    const job = await prisma.cardGenerationJob.findUnique({
      where: { id: jobId },
      include: { outputFile: true },
    });
    if (!job) throw notFound('Card generation job not found');
    assertSchoolAccess(req.auth!, job.schoolId);

    if (job.status !== 'COMPLETED' || !job.outputFile) {
      throw badRequest('The export is not ready yet');
    }

    const pdfBuffer = await storageAdapter.getObject(job.outputFile.storageKey);

    await recordAuditEvent({
      actorUserId: req.auth!.userId,
      schoolId: job.schoolId,
      action: 'CARD_PDF_DOWNLOADED',
      entityType: 'CardGenerationJob',
      entityId: job.id,
      metadata: { fileId: job.outputFile.id },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.setHeader('Content-Type', job.outputFile.mimeType);
    res.setHeader('Content-Length', String(pdfBuffer.length));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${job.outputFile.originalName}"`
    );
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
});
