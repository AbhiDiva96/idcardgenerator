import { prisma } from '../../lib/db/prisma.js';
import type { Prisma } from '@prisma/client';

export async function recordAuditEvent(params: {
  actorUserId?: string | null;
  schoolId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  correlationId?: string | null;
}): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorUserId: params.actorUserId ?? null,
      schoolId: params.schoolId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      metadataJson: (params.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
      ipAddress: params.ipAddress ?? null,
      correlationId: params.correlationId ?? null,
    },
  });
}
