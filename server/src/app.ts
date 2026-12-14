import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { logger } from './lib/logger/logger.js';
import { prisma } from './lib/db/prisma.js';
import { HttpError } from './lib/errors/http-error.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { schoolsRouter } from './modules/schools/schools.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { fontsRouter } from './modules/fonts/fonts.routes.js';
import { importsRouter } from './modules/imports/imports.routes.js';
import { studentsRouter } from './modules/students/students.routes.js';
import { cardTemplatesRouter } from './modules/card-templates/card-templates.routes.js';
import { cardGenerationRouter } from './modules/card-generation/card-generation.routes.js';
import { filesRouter } from './modules/files/files.routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: env.CLIENT_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  app.use((req: Request, res: Response, next: NextFunction) => {
    const cid = req.header('x-correlation-id') || crypto.randomUUID();
    req.correlationId = cid;
    res.setHeader('x-correlation-id', cid);

    const start = Date.now();
    res.on('finish', () => {
      logger.info(
        {
          correlationId: cid,
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Date.now() - start,
          userId: req.auth?.userId,
        },
        'HTTP request'
      );
    });
    next();
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: 'ok',
        db: 'connected',
        queueDriver: env.QUEUE_DRIVER,
        storageDriver: env.STORAGE_DRIVER,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      logger.error({ err }, 'Health check failed');
      res.status(503).json({ status: 'degraded', db: 'disconnected' });
    }
  });

  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/schools', schoolsRouter);
  app.use('/api/settings', settingsRouter);
  // Mount imports routes before students /:studentId route
  app.use('/api/students', importsRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/card-templates', cardTemplatesRouter);
  app.use('/api/card-generation-jobs', cardGenerationRouter);
  app.use('/api/files', filesRouter);
  app.use('/api/fonts', fontsRouter);

  app.use((_req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'API route not found' },
    });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      });
      return;
    }

    if (err instanceof ZodError) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: err.issues[0]?.message ?? 'Invalid request input',
          details: err.issues,
        },
      });
      return;
    }

    if (err instanceof multer.MulterError) {
      res.status(400).json({
        error: {
          code: 'UPLOAD_ERROR',
          message: err.message,
        },
      });
      return;
    }

    if ((err as { code?: string })?.code === 'P2002') {
      res.status(409).json({
        error: {
          code: 'CONFLICT',
          message: 'A record with this unique value already exists',
        },
      });
      return;
    }

    logger.error(
      { err, correlationId: req.correlationId, path: req.originalUrl },
      'Unhandled server error'
    );

    res.status(500).json({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected server error occurred',
      },
    });
  });

  return app;
}
