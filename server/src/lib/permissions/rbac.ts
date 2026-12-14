import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { hashSessionToken, SESSION_COOKIE_NAME } from '../auth/session.js';
import { forbidden, unauthorized } from '../errors/http-error.js';

export interface AuthContext {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  assignedSchoolIds: string[];
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      correlationId?: string;
    }
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (!rawToken) {
      throw unauthorized();
    }
    const tokenHash = hashSessionToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            schoolAssignments: {
              select: {
                schoolId: true,
                school: { select: { isActive: true } },
              },
            },
          },
        },
      },
    });

    if (!session || session.expiresAt < new Date()) {
      if (session) {
        await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      }
      throw unauthorized('Session expired');
    }

    if (!session.user.isActive) {
      throw unauthorized('Account is deactivated');
    }

    const assignedSchoolIds = session.user.schoolAssignments
      .filter((a) => a.school.isActive)
      .map((a) => a.schoolId);

    req.auth = {
      userId: session.user.id,
      email: session.user.email,
      name: session.user.name,
      role: session.user.role,
      assignedSchoolIds,
      sessionId: session.id,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(unauthorized());
      return;
    }
    if (!roles.includes(req.auth.role)) {
      next(forbidden('Insufficient permissions'));
      return;
    }
    next();
  };
}

/**
 * Resolves the authorized schoolId for the current request.
 * - For SCHOOL_ADMIN: NEVER trusts an arbitrary client-supplied schoolId; verifies against DB assignments.
 *   If requestedSchoolId is omitted and the admin has >= 1 assigned school, defaults to the first assigned school
 *   (or requires explicit selection from their assigned list via x-school-id header / param).
 * - For MAIN_ADMIN: accepts requestedSchoolId or returns null if cross-school access is permitted.
 */
export function resolveSchoolScope(
  auth: AuthContext,
  requestedSchoolId?: string | null,
  options: { requireForMainAdmin?: boolean } = {}
): string | null {
  const candidate =
    typeof requestedSchoolId === 'string' && requestedSchoolId.trim().length > 0
      ? requestedSchoolId.trim()
      : null;

  if (auth.role === 'MAIN_ADMIN') {
    if (!candidate && options.requireForMainAdmin) {
      throw forbidden('A schoolId is required for this operation');
    }
    return candidate;
  }

  // SCHOOL_ADMIN must have at least one active school assignment
  if (auth.assignedSchoolIds.length === 0) {
    throw forbidden('No active school is assigned to your account');
  }

  if (candidate) {
    if (!auth.assignedSchoolIds.includes(candidate)) {
      throw forbidden('You do not have access to the requested school');
    }
    return candidate;
  }

  return auth.assignedSchoolIds[0];
}

export function assertSchoolAccess(auth: AuthContext, targetSchoolId: string): void {
  if (auth.role === 'MAIN_ADMIN') return;
  if (!auth.assignedSchoolIds.includes(targetSchoolId)) {
    throw forbidden('You do not have access to this school resource');
  }
}
