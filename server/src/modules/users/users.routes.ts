import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/db/prisma.js';
import { requireAuth, requireRole } from '../../lib/permissions/rbac.js';
import { hashPassword } from '../../lib/auth/password.js';
import { badRequest, conflict, notFound } from '../../lib/errors/http-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { uuidSchema } from '../../lib/validation/common.js';

export const usersRouter = Router();

usersRouter.use(requireAuth, requireRole('MAIN_ADMIN'));

const createUserSchema = z.object({
  email: z.string().trim().email().max(255),
  name: z.string().trim().min(2).max(120),
  password: z.string().min(8).max(128),
  role: z.enum(['MAIN_ADMIN', 'SCHOOL_ADMIN']).default('SCHOOL_ADMIN'),
  schoolIds: z.array(uuidSchema).default([]),
  isActive: z.boolean().default(true),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  password: z.string().min(8).max(128).optional(),
  role: z.enum(['MAIN_ADMIN', 'SCHOOL_ADMIN']).optional(),
  schoolIds: z.array(uuidSchema).optional(),
  isActive: z.boolean().optional(),
});

usersRouter.get('/', async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        schoolAssignments: {
          include: {
            school: { select: { id: true, name: true, code: true, isActive: true } },
          },
        },
      },
    });

    res.json({
      users: users.map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role,
        isActive: u.isActive,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
        schools: u.schoolAssignments.map((a) => a.school),
      })),
    });
  } catch (err) {
    next(err);
  }
});

usersRouter.post('/', async (req, res, next) => {
  try {
    const input = createUserSchema.parse(req.body);
    const email = input.email.toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw conflict('A user with this email already exists');
    }

    if (input.schoolIds.length > 0) {
      const count = await prisma.school.count({ where: { id: { in: input.schoolIds } } });
      if (count !== input.schoolIds.length) {
        throw badRequest('One or more schoolIds do not exist');
      }
    }

    const passwordHash = await hashPassword(input.password);
    const created = await prisma.user.create({
      data: {
        email,
        name: input.name,
        passwordHash,
        role: input.role,
        isActive: input.isActive,
        schoolAssignments: {
          create: input.schoolIds.map((schoolId) => ({ schoolId })),
        },
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        createdAt: true,
        schoolAssignments: {
          include: {
            school: { select: { id: true, name: true, code: true, isActive: true } },
          },
        },
      },
    });

    await recordAuditEvent({
      actorUserId: req.auth!.userId,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: created.id,
      metadata: { role: created.role, schoolIds: input.schoolIds },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.status(201).json({
      user: {
        id: created.id,
        email: created.email,
        name: created.name,
        role: created.role,
        isActive: created.isActive,
        createdAt: created.createdAt,
        schools: created.schoolAssignments.map((a) => a.school),
      },
    });
  } catch (err) {
    next(err);
  }
});

usersRouter.patch('/:userId', async (req, res, next) => {
  try {
    const userId = uuidSchema.parse(req.params.userId);
    const input = updateUserSchema.parse(req.body);

    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      throw notFound('User not found');
    }

    if (input.schoolIds && input.schoolIds.length > 0) {
      const count = await prisma.school.count({ where: { id: { in: input.schoolIds } } });
      if (count !== input.schoolIds.length) {
        throw badRequest('One or more schoolIds do not exist');
      }
    }

    const passwordHash = input.password ? await hashPassword(input.password) : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      if (input.schoolIds !== undefined) {
        await tx.userSchool.deleteMany({ where: { userId } });
        if (input.schoolIds.length > 0) {
          await tx.userSchool.createMany({
            data: input.schoolIds.map((schoolId) => ({ userId, schoolId })),
          });
        }
      }

      if (input.isActive === false) {
        await tx.session.deleteMany({ where: { userId } });
      }

      return tx.user.update({
        where: { id: userId },
        data: {
          name: input.name,
          role: input.role,
          isActive: input.isActive,
          passwordHash,
        },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
          schoolAssignments: {
            include: {
              school: { select: { id: true, name: true, code: true, isActive: true } },
            },
          },
        },
      });
    });

    await recordAuditEvent({
      actorUserId: req.auth!.userId,
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: updated.id,
      metadata: {
        role: updated.role,
        isActive: updated.isActive,
        schoolIdsUpdated: input.schoolIds !== undefined,
      },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    res.json({
      user: {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        role: updated.role,
        isActive: updated.isActive,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
        schools: updated.schoolAssignments.map((a) => a.school),
      },
    });
  } catch (err) {
    next(err);
  }
});
