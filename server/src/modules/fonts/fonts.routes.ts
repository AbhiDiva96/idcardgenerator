import { Router } from 'express';
import multer from 'multer';
import { prisma } from '../../lib/db/prisma.js';
import { assertSchoolAccess, requireAuth, requireRole, resolveSchoolScope } from '../../lib/permissions/rbac.js';
import { badRequest, notFound } from '../../lib/errors/http-error.js';
import { uuidSchema } from '../../lib/validation/common.js';
import { savePrivateFile } from '../../lib/storage/storage.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { BUILTIN_FONTS, builtinFontPath, buildFontCss, detectFontMime, FONT_ID_PATTERN } from './fonts.js';

export const fontsRouter = Router();

fontsRouter.use(requireAuth);

const fontUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

const displayName = (fileName: string) => fileName.replace(/\.[^.]+$/, '').slice(0, 60);

// Built-in fonts plus the uploaded ones visible to this school
fontsRouter.get('/', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const requested = typeof req.query.schoolId === 'string' ? uuidSchema.parse(req.query.schoolId) : undefined;
    const schoolId = resolveSchoolScope(auth, requested) ?? null;
    const uploaded = await prisma.storedFile.findMany({
      where: { purpose: 'FONT', OR: [{ schoolId: null }, ...(schoolId ? [{ schoolId }] : [])] },
      orderBy: { originalName: 'asc' },
      select: { id: true, originalName: true },
    });
    res.json({
      fonts: [
        ...uploaded.map((f) => ({ id: `file:${f.id}`, name: displayName(f.originalName), group: 'Uploaded' })),
        ...BUILTIN_FONTS.map((f) => ({ id: `builtin:${f.slug}`, name: f.name, group: f.group })),
      ],
    });
  } catch (err) {
    next(err);
  }
});

fontsRouter.get('/css', async (req, res, next) => {
  try {
    const auth = req.auth!;
    const ids = String(req.query.ids ?? '').split(',').filter((id) => FONT_ID_PATTERN.test(id)).slice(0, 30);
    // file URLs are authorised again when fetched
    const css = await buildFontCss(ids, auth.role === 'MAIN_ADMIN' ? {} : { schoolId: auth.assignedSchoolIds[0] ?? null });
    res.type('text/css').setHeader('Cache-Control', 'private, max-age=60');
    res.send(css);
  } catch (err) {
    next(err);
  }
});

fontsRouter.get('/builtin/:slug/:subset/:weight', (req, res, next) => {
  const { slug, subset, weight } = req.params;
  // every path segment is checked against a fixed list before touching the disk
  if (!BUILTIN_FONTS.some((f) => f.slug === slug) || !['latin', 'devanagari'].includes(subset) || !['400', '700'].includes(weight)) {
    return next(notFound('Font not found'));
  }
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.type('font/woff2').sendFile(builtinFontPath(slug, subset, weight), (err) => err && next(notFound('Font not found')));
});

fontsRouter.post('/', requireRole('MAIN_ADMIN'), fontUpload.single('file'), async (req, res, next) => {
  try {
    const auth = req.auth!;
    const requested = req.body.schoolId ? uuidSchema.parse(req.body.schoolId) : undefined;
    // main admin may upload a font for everyone; school admins only for their own school
    const schoolId = auth.role === 'MAIN_ADMIN' ? (requested ?? null) : resolveSchoolScope(auth, requested)!;
    if (schoolId) assertSchoolAccess(auth, schoolId);
    if (!req.file) throw badRequest('Choose a font file');
    const mimeType = detectFontMime(req.file.buffer);
    if (!mimeType) throw badRequest('This is not a TTF, OTF, WOFF or WOFF2 font file');

    const stored = await savePrivateFile({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType,
      purpose: 'FONT',
      schoolId,
      uploadedById: auth.userId,
    });
    await recordAuditEvent({
      actorUserId: auth.userId,
      schoolId,
      action: 'FONT_UPLOADED',
      entityType: 'StoredFile',
      entityId: stored.id,
      metadata: { name: stored.originalName },
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });
    res.status(201).json({ font: { id: `file:${stored.id}`, name: displayName(stored.originalName), group: 'Uploaded' } });
  } catch (err) {
    next(err);
  }
});
