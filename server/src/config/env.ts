import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://postgres:postgres@localhost:5432/sms_idcards?schema=public'),
  SESSION_SECRET: z
    .string()
    .min(16)
    .default('dev-only-session-secret-change-me-32chars'),
  FILE_SIGNING_SECRET: z
    .string()
    .min(16)
    .default('dev-only-file-signing-secret-change-me-32'),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(168),
  QUEUE_DRIVER: z.enum(['postgres', 'bullmq']).default('postgres'),
  REDIS_URL: z.string().optional().default(''),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('./storage'),
  S3_BUCKET: z.string().optional().default(''),
  S3_REGION: z.string().optional().default('us-east-1'),
  S3_ENDPOINT: z.string().optional().default(''),
  S3_ACCESS_KEY_ID: z.string().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(''),
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
  MAX_PHOTO_SIZE_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024),
  MAX_IMPORT_SIZE_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  MAX_TEMPLATE_IMAGE_SIZE_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024),
  IMPORT_BATCH_SIZE: z.coerce.number().int().positive().default(100),
  CARD_GEN_BATCH_SIZE: z.coerce.number().int().positive().default(25),
  RUN_EMBEDDED_WORKER: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
});

export const env = envSchema.parse(process.env);
