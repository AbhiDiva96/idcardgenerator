import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/db/prisma.js';
import { requireAuth, requireRole } from '../../lib/permissions/rbac.js';
import { recordAuditEvent } from '../audit/audit.service.js';

export const settingsRouter = Router();

settingsRouter.use(requireAuth, requireRole('MAIN_ADMIN'));

const platformSettingsSchema = z.object({
  platformName: z.string().trim().min(2).max(120).optional(),
  defaultAcademicYear: z.string().trim().min(2).max(32).optional(),
  allowSchoolCustomTemplates: z.boolean().optional(),
  supportEmail: z.string().trim().email().max(160).optional().or(z.literal('')),
});

const DEFAULT_SETTINGS = {
  platformName: 'IdCard by avcreation',
  defaultAcademicYear: '2026-27',
  allowSchoolCustomTemplates: true,
  supportEmail: 'support@campusid.local',
};

settingsRouter.get('/', async (_req, res, next) => {
  try {
    const row = await prisma.platformSetting.findUnique({ where: { key: 'platform_config' } });
    const merged = {
      ...DEFAULT_SETTINGS,
      ...((row?.valueJson as Record<string, unknown> | undefined) ?? {}),
    };
    res.json({ settings: merged });
  } catch (err) {
    next(err);
  }
});

settingsRouter.patch('/', async (req, res, next) => {
  try {
    const input = platformSettingsSchema.parse(req.body);
    const existing = await prisma.platformSetting.findUnique({ where: { key: 'platform_config' } });
    const nextValue = {
      ...DEFAULT_SETTINGS,
      ...((existing?.valueJson as Record<string, unknown> | undefined) ?? {}),
      ...input,
    };

    await prisma.platformSetting.upsert({
      where: { key: 'platform_config' },
      create: {
        key: 'platform_config',
        valueJson: nextValue,
        updatedById: req.auth!.userId,
      },
      update: {
        valueJson: nextValue,
        updatedById: req.auth!.userId,
      },
    });

    await recordAuditEvent({
      actorUserId: req.auth!.userId,
      action: 'PLATFORM_SETTINGS_UPDATED',
      entityType: 'PlatformSetting',
      entityId: 'platform_config',
      metadata: nextValue,
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.json({ settings: nextValue });
  } catch (err) {
    next(err);
  }
});

settingsRouter.get('/audit-logs', async (req, res, next) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 50)));
    const logs = await prisma.auditLog.findMany({
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        actor: { select: { id: true, name: true, email: true, role: true } },
        school: { select: { id: true, name: true, code: true } },
      },
    });
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});
