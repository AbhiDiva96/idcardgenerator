import { Router } from 'express';
import { prisma } from '../../lib/db/prisma.js';
import { requireAuth, assertSchoolAccess, accessibleSchoolIds } from '../../lib/permissions/rbac.js';
import { createSignedFileToken, verifySignedFileToken } from '../../lib/auth/session.js';
import { storageAdapter } from '../../lib/storage/storage.js';
import { forbidden, notFound, unauthorized } from '../../lib/errors/http-error.js';

export const filesRouter = Router();

async function authorizeFileRead(fileId: string, userId: string, role: string, assignedSchoolIds: string[], wantsDownload = false) {
  const file = await prisma.storedFile.findUnique({ where: { id: fileId } });
  // Import spreadsheets are deleted after processing, so there is nothing to download
  if (!file || file.purpose === 'IMPORT_XLSX') {
    throw notFound('File not found');
  }

  if (role === 'MAIN_ADMIN') {
    return file;
  }

  if (role === 'VENDOR' && wantsDownload) {
    throw forbidden('Vendors cannot download files');
  }

  if (file.purpose === 'GENERATED_PDF') {
    throw forbidden('Only the main admin can download ID card files');
  }

  // Platform-wide template backgrounds are readable by authenticated School Admins
  if (file.schoolId === null && (file.purpose === 'TEMPLATE_BACKGROUND' || file.purpose === 'FONT')) {
    return file;
  }

  if (!file.schoolId || !assignedSchoolIds.includes(file.schoolId)) {
    throw forbidden('You do not have access to this file');
  }

  void userId;
  return file;
}

filesRouter.get('/signed/:token', async (req, res, next) => {
  try {
    const parsed = verifySignedFileToken(req.params.token);
    if (!parsed) {
      throw unauthorized('Signed file link is invalid or expired');
    }

    const user = await prisma.user.findUnique({
      where: { id: parsed.userId },
      include: {
        schoolAssignments: {
          select: { schoolId: true, school: { select: { isActive: true } } },
        },
      },
    });
    if (!user || !user.isActive) {
      throw unauthorized('User account unavailable');
    }

    const assignedSchoolIds = await accessibleSchoolIds(user);

    const file = await authorizeFileRead(parsed.fileId, user.id, user.role, assignedSchoolIds, req.query.download === '1');
    const buffer = await storageAdapter.getObject(file.storageKey);

    const isDownload =
      file.purpose === 'GENERATED_PDF' || req.query.download === '1';

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${file.originalName}"`
    );
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

filesRouter.get('/:fileId/signed-url', requireAuth, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const file = await authorizeFileRead(
      req.params.fileId,
      auth.userId,
      auth.role,
      auth.assignedSchoolIds
    );
    const token = createSignedFileToken({
      fileId: file.id,
      userId: auth.userId,
      expiresInSeconds: 180,
    });
    res.json({
      url: `/api/files/signed/${token}`,
      expiresInSeconds: 180,
    });
  } catch (err) {
    next(err);
  }
});

filesRouter.get('/:fileId', requireAuth, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const file = await authorizeFileRead(
      req.params.fileId,
      auth.userId,
      auth.role,
      auth.assignedSchoolIds,
      req.query.download === '1'
    );
    if (file.schoolId) {
      assertSchoolAccess(auth, file.schoolId);
    }

    const buffer = await storageAdapter.getObject(file.storageKey);
    const isDownload =
      file.purpose === 'GENERATED_PDF' || req.query.download === '1';

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${file.originalName}"`
    );
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});
