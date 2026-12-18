import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../../lib/db/prisma.js';
import { verifyPassword } from '../../lib/auth/password.js';
import {
  clearSessionCookie,
  createUserSession,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
  setSessionCookie,
} from '../../lib/auth/session.js';
import { requireAuth } from '../../lib/permissions/rbac.js';
import { unauthorized } from '../../lib/errors/http-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { env } from '../../config/env.js';

export const authRouter = Router();

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 200 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many login attempts. Please try again later.' } },
});

const schoolSummarySelect = {
  id: true,
  name: true,
  code: true,
  isActive: true,
  primaryColor: true,
  accentColor: true,
  logoFileId: true,
} as const;

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(256),
});

authRouter.post('/login', loginRateLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const email = parsed.email.toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        schoolAssignments: {
          include: {
            school: {
              select: {
                id: true,
                name: true,
                code: true,
                isActive: true,
                primaryColor: true,
                accentColor: true,
                logoFileId: true,
              },
            },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw unauthorized('Invalid email or password');
    }

    const valid = await verifyPassword(parsed.password, user.passwordHash);
    if (!valid) {
      throw unauthorized('Invalid email or password');
    }

    const { rawToken, expiresAt } = await createUserSession(user.id, req);
    setSessionCookie(res, rawToken, expiresAt);

    await recordAuditEvent({
      actorUserId: user.id,
      action: 'AUTH_LOGIN',
      entityType: 'User',
      entityId: user.id,
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });

    const schools =
      user.role === 'VENDOR'
        ? await prisma.school.findMany({ where: { createdById: user.id, isActive: true }, orderBy: { name: 'asc' }, select: schoolSummarySelect })
        : user.schoolAssignments.map((a) => a.school).filter((s) => s.isActive);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        schools,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (rawToken) {
      await revokeSessionByToken(rawToken);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const schools =
      auth.role === 'MAIN_ADMIN'
        ? await prisma.school.findMany({
            where: { isActive: true },
            orderBy: { name: 'asc' },
            select: {
              id: true,
              name: true,
              code: true,
              isActive: true,
              primaryColor: true,
              accentColor: true,
              logoFileId: true,
            },
          })
        : await prisma.school.findMany({
            where: { id: { in: auth.assignedSchoolIds }, isActive: true },
            orderBy: { name: 'asc' },
            select: {
              id: true,
              name: true,
              code: true,
              isActive: true,
              primaryColor: true,
              accentColor: true,
              logoFileId: true,
            },
          });

    res.json({
      user: {
        id: auth.userId,
        email: auth.email,
        name: auth.name,
        role: auth.role,
        schools,
      },
    });
  } catch (err) {
    next(err);
  }
});
