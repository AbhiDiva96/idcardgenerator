import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/db/prisma.js';
import {
  assertSchoolAccess,
  requireAuth, requireRole,
  resolveSchoolScope,
} from '../../lib/permissions/rbac.js';
import { badRequest, forbidden, notFound } from '../../lib/errors/http-error.js';
import { uuidSchema } from '../../lib/validation/common.js';
import { detectVerifiedMimeType, savePrivateFile } from '../../lib/storage/storage.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { env } from '../../config/env.js';
import {
  cardTemplateConfigSchema,
  createDefaultTemplateConfig,
} from './card-template.schema.js';
import { cardSizeMm } from './card-size.js';

export const cardTemplatesRouter = Router();

cardTemplatesRouter.use(requireAuth);

// School admins may read designs (for previews) but only the main admin changes them
// Vendors manage designs for their own schools only; the handlers below keep platform-wide designs main-admin only
const mainAdminOnly = requireRole('MAIN_ADMIN', 'VENDOR');

/**
 * Vendors may change or delete only designs they created themselves, for schools they registered.
 * Designs made by the main admin (platform-wide or per school) stay read-only to them.
 */
function assertVendorOwns(auth: { role: string; userId: string; assignedSchoolIds: string[] }, template: { schoolId: string | null; createdById: string | null }) {
  if (auth.role === 'MAIN_ADMIN') return;
  if (auth.role !== 'VENDOR' || !template.schoolId || !auth.assignedSchoolIds.includes(template.schoolId) || template.createdById !== auth.userId) {
    throw forbidden('You can only change card designs you created');
  }
}

const bgUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_TEMPLATE_IMAGE_SIZE_BYTES },
});

const createTemplateSchema = z.object({
  schoolId: uuidSchema.nullable().optional(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).nullable().optional(),
  orientation: z.enum(['PORTRAIT', 'LANDSCAPE']).default('PORTRAIT'),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  configJson: cardTemplateConfigSchema.optional(),
});

const updateTemplateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(400).nullable().optional(),
  orientation: z.enum(['PORTRAIT', 'LANDSCAPE']).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  configJson: cardTemplateConfigSchema.optional(),
});

cardTemplatesRouter.get('/', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const requestedSchoolId =
      typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined;
    const includeInactive = req.query.includeInactive === 'true';

    let where: Prisma.CardTemplateWhereInput;
    if (auth.role === 'MAIN_ADMIN') {
      if (requestedSchoolId) {
        const sid = uuidSchema.parse(requestedSchoolId);
        where = {
          ...(includeInactive ? {} : { isActive: true }),
          OR: [{ schoolId: null }, { schoolId: sid }],
        };
      } else {
        where = includeInactive ? {} : { isActive: true };
      }
    } else {
      const sid = resolveSchoolScope(auth, requestedSchoolId);
      where = {
        isActive: true,
        OR: [{ schoolId: null }, { schoolId: sid! }],
      };
    }

    const templates = await prisma.cardTemplate.findMany({
      where,
      orderBy: [{ schoolId: 'asc' }, { isDefault: 'desc' }, { updatedAt: 'desc' }],
      include: {
        school: { select: { id: true, name: true, code: true } },
      },
    });

    res.json({ templates });
  } catch (err) {
    next(err);
  }
});

cardTemplatesRouter.post('/', mainAdminOnly, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const input = createTemplateSchema.parse(req.body);

    let targetSchoolId: string | null = null;
    if (auth.role === 'MAIN_ADMIN') {
      if (input.schoolId) {
        const school = await prisma.school.findUnique({ where: { id: input.schoolId } });
        if (!school) throw badRequest('Target school not found');
        targetSchoolId = school.id;
      } else {
        targetSchoolId = null; // Platform-wide template format uploaded by Main Admin
      }
    } else {
      // School Admin can create school-specific templates only for their authorized school
      targetSchoolId = resolveSchoolScope(auth, input.schoolId ?? undefined)!;
    }

    const orientation = input.orientation;
    const { widthMm, heightMm } = cardSizeMm(orientation);

    let primaryColor = '#1e3a8a';
    let accentColor = '#0ea5e9';
    if (targetSchoolId) {
      const school = await prisma.school.findUnique({ where: { id: targetSchoolId } });
      if (school) {
        primaryColor = school.primaryColor;
        accentColor = school.accentColor;
      }
    }

    const configJson =
      input.configJson ?? createDefaultTemplateConfig(orientation, primaryColor, accentColor);

    const created = await prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.cardTemplate.updateMany({
          where: { schoolId: targetSchoolId },
          data: { isDefault: false },
        });
      }
      return tx.cardTemplate.create({
        data: {
          schoolId: targetSchoolId,
          name: input.name,
          description: input.description ?? null,
          orientation,
          widthMm,
          heightMm,
          isDefault: input.isDefault ?? false,
          isActive: input.isActive ?? true,
          configJson: configJson as unknown as Prisma.InputJsonValue,
          createdById: auth.userId,
        },
        include: {
          school: { select: { id: true, name: true, code: true } },
        },
      });
    });

    await recordAuditEvent({
      actorUserId: auth.userId,
      schoolId: targetSchoolId,
      action: 'TEMPLATE_CREATED',
      entityType: 'CardTemplate',
      entityId: created.id,
      metadata: { name: created.name, scope: targetSchoolId ? 'SCHOOL' : 'PLATFORM' },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.status(201).json({ template: created });
  } catch (err) {
    next(err);
  }
});

cardTemplatesRouter.post('/:templateId/clone', mainAdminOnly, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const templateId = uuidSchema.parse(req.params.templateId);
    const body = z
      .object({
        schoolId: uuidSchema.optional(),
        name: z.string().trim().min(2).max(120).optional(),
      })
      .parse(req.body ?? {});

    const source = await prisma.cardTemplate.findUnique({ where: { id: templateId } });
    if (!source) throw notFound('Source template not found');

    if (source.schoolId && auth.role !== 'MAIN_ADMIN') {
      assertSchoolAccess(auth, source.schoolId);
    }
    if (!source.isActive && auth.role !== 'MAIN_ADMIN') throw notFound('Source template not found');

    const targetSchoolId =
      auth.role === 'MAIN_ADMIN'
        ? body.schoolId ?? source.schoolId
        : resolveSchoolScope(auth, body.schoolId)!;

    const cloned = await prisma.cardTemplate.create({
      data: {
        schoolId: targetSchoolId,
        name: body.name ?? `${source.name} (Copy)`,
        description: source.description,
        orientation: source.orientation,
        widthMm: source.widthMm,
        heightMm: source.heightMm,
        frontBackgroundFileId: source.frontBackgroundFileId,
        backBackgroundFileId: source.backBackgroundFileId,
        configJson: source.configJson as Prisma.InputJsonValue,
        isDefault: false,
        isActive: true,
        createdById: auth.userId,
      },
      include: {
        school: { select: { id: true, name: true, code: true } },
      },
    });

    res.status(201).json({ template: cloned });
  } catch (err) {
    next(err);
  }
});

cardTemplatesRouter.patch('/:templateId', mainAdminOnly, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const templateId = uuidSchema.parse(req.params.templateId);
    const input = updateTemplateSchema.parse(req.body);

    const existing = await prisma.cardTemplate.findUnique({ where: { id: templateId } });
    if (!existing) throw notFound('Template not found');

    if (auth.role !== 'MAIN_ADMIN') {
      if (!existing.schoolId) {
        throw forbidden('Only Main Admin can edit platform-wide templates; clone it for your school instead');
      }
      assertSchoolAccess(auth, existing.schoolId);
      assertVendorOwns(auth, existing);
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.cardTemplate.updateMany({
          where: { schoolId: existing.schoolId, id: { not: existing.id } },
          data: { isDefault: false },
        });
      }

      return tx.cardTemplate.update({
        where: { id: existing.id },
        data: {
          name: input.name,
          description: input.description,
          orientation: input.orientation,
          ...(input.orientation && cardSizeMm(input.orientation)),
          isDefault: input.isDefault,
          isActive: input.isActive,
          version: input.configJson ? { increment: 1 } : undefined,
          configJson: input.configJson as unknown as Prisma.InputJsonValue | undefined,
        },
        include: {
          school: { select: { id: true, name: true, code: true } },
        },
      });
    });

    await recordAuditEvent({
      actorUserId: auth.userId,
      schoolId: existing.schoolId,
      action: 'TEMPLATE_UPDATED',
      entityType: 'CardTemplate',
      entityId: updated.id,
      metadata: { version: updated.version },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.json({ template: updated });
  } catch (err) {
    next(err);
  }
});

// Hard-deletes an unused template; one referenced by card batches or imports is archived instead
cardTemplatesRouter.delete('/:templateId', mainAdminOnly, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const templateId = uuidSchema.parse(req.params.templateId);
    const existing = await prisma.cardTemplate.findUnique({
      where: { id: templateId },
      include: { _count: { select: { generationJobs: true, importJobs: true } } },
    });
    if (!existing) throw notFound('Template not found');

    if (auth.role !== 'MAIN_ADMIN') {
      if (!existing.schoolId) {
        throw forbidden('Only Main Admin can delete platform-wide templates');
      }
      assertSchoolAccess(auth, existing.schoolId);
      assertVendorOwns(auth, existing);
    }

    const inUse = existing._count.generationJobs + existing._count.importJobs > 0;
    if (inUse) {
      await prisma.cardTemplate.update({
        where: { id: existing.id },
        data: { isActive: false, isDefault: false },
      });
    } else {
      await prisma.cardTemplate.delete({ where: { id: existing.id } });
    }

    await recordAuditEvent({
      actorUserId: auth.userId,
      schoolId: existing.schoolId,
      action: inUse ? 'TEMPLATE_ARCHIVED' : 'TEMPLATE_DELETED',
      entityType: 'CardTemplate',
      entityId: existing.id,
      metadata: { name: existing.name },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.json({ archived: inUse });
  } catch (err) {
    next(err);
  }
});

cardTemplatesRouter.post(
  '/:templateId/backgrounds',
  mainAdminOnly,
  bgUpload.fields([
    { name: 'front', maxCount: 1 },
    { name: 'back', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const auth = req.auth!;
      const templateId = uuidSchema.parse(req.params.templateId);
      const existing = await prisma.cardTemplate.findUnique({ where: { id: templateId } });
      if (!existing) throw notFound('Template not found');

      if (auth.role !== 'MAIN_ADMIN') {
        if (!existing.schoolId) {
          throw forbidden('Only Main Admin can modify platform template backgrounds');
        }
        assertSchoolAccess(auth, existing.schoolId);
        assertVendorOwns(auth, existing);
      }

      const files = req.files as { front?: Express.Multer.File[]; back?: Express.Multer.File[] } | undefined;
      const frontFile = files?.front?.[0];
      const backFile = files?.back?.[0];

      if (!frontFile && !backFile) {
        throw badRequest('Upload at least a front or back background image');
      }

      let frontBackgroundFileId = existing.frontBackgroundFileId;
      let backBackgroundFileId = existing.backBackgroundFileId;

      if (frontFile) {
        const mime = detectVerifiedMimeType(frontFile.buffer, [
          'image/png',
          'image/jpeg',
          'image/webp',
        ]);
        const stored = await savePrivateFile({
          buffer: frontFile.buffer,
          originalName: frontFile.originalname,
          mimeType: mime,
          purpose: 'TEMPLATE_BACKGROUND',
          schoolId: existing.schoolId,
          uploadedById: auth.userId,
        });
        frontBackgroundFileId = stored.id;
      }

      if (backFile) {
        const mime = detectVerifiedMimeType(backFile.buffer, [
          'image/png',
          'image/jpeg',
          'image/webp',
        ]);
        const stored = await savePrivateFile({
          buffer: backFile.buffer,
          originalName: backFile.originalname,
          mimeType: mime,
          purpose: 'TEMPLATE_BACKGROUND',
          schoolId: existing.schoolId,
          uploadedById: auth.userId,
        });
        backBackgroundFileId = stored.id;
      }

      const updated = await prisma.cardTemplate.update({
        where: { id: existing.id },
        data: {
          frontBackgroundFileId,
          backBackgroundFileId,
          version: { increment: 1 },
        },
        include: {
          school: { select: { id: true, name: true, code: true } },
        },
      });

      await recordAuditEvent({
        actorUserId: auth.userId,
        schoolId: existing.schoolId,
        action: 'TEMPLATE_BACKGROUND_UPLOADED',
        entityType: 'CardTemplate',
        entityId: updated.id,
        metadata: {
          frontUpdated: Boolean(frontFile),
          backUpdated: Boolean(backFile),
        },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ template: updated });
    } catch (err) {
      next(err);
    }
  }
);
