import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  CopyObjectCommand,
} from '@aws-sdk/client-s3';
import type { FilePurpose } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../db/prisma.js';
import { badRequest } from '../errors/http-error.js';

export interface StorageAdapter {
  driverName: 'local' | 's3';
  putObject(key: string, data: Buffer, mimeType: string): Promise<void>;
  getObject(key: string): Promise<Buffer>;
  moveObject(sourceKey: string, destinationKey: string, mimeType: string): Promise<void>;
  deleteObject(key: string): Promise<void>;
}

class LocalStorageAdapter implements StorageAdapter {
  public readonly driverName = 'local' as const;
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(process.cwd(), baseDir);
  }

  private resolveSafePath(key: string): string {
    const normalized = path.posix.normalize(key).replace(/^\/+/, '');
    if (normalized.startsWith('..') || normalized.includes('..')) {
      throw new Error('Invalid storage key');
    }
    const target = path.resolve(this.baseDir, normalized);
    if (!target.startsWith(this.baseDir + path.sep) && target !== this.baseDir) {
      throw new Error('Path traversal rejected');
    }
    return target;
  }

  async putObject(key: string, data: Buffer): Promise<void> {
    const fullPath = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, data);
  }

  async getObject(key: string): Promise<Buffer> {
    const fullPath = this.resolveSafePath(key);
    return fs.readFile(fullPath);
  }

  async moveObject(sourceKey: string, destinationKey: string): Promise<void> {
    const src = this.resolveSafePath(sourceKey);
    const dst = this.resolveSafePath(destinationKey);
    await fs.mkdir(path.dirname(dst), { recursive: true });
    await fs.rename(src, dst);
  }

  async deleteObject(key: string): Promise<void> {
    const fullPath = this.resolveSafePath(key);
    await fs.unlink(fullPath).catch(() => undefined);
  }
}

class S3StorageAdapter implements StorageAdapter {
  public readonly driverName = 's3' as const;
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor() {
    if (!env.S3_BUCKET) {
      throw new Error('S3_BUCKET must be configured when STORAGE_DRIVER=s3');
    }
    this.bucket = env.S3_BUCKET;
    this.client = new S3Client({
      region: env.S3_REGION || 'us-east-1',
      endpoint: env.S3_ENDPOINT || undefined,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials:
        env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? {
              accessKeyId: env.S3_ACCESS_KEY_ID,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            }
          : undefined,
    });
  }

  async putObject(key: string, data: Buffer, mimeType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: data,
        ContentType: mimeType,
      })
    );
  }

  async getObject(key: string): Promise<Buffer> {
    const resp = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })
    );
    if (!resp.Body) {
      throw new Error('Empty S3 body');
    }
    const chunks: Uint8Array[] = [];
    for await (const chunk of resp.Body as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  async moveObject(sourceKey: string, destinationKey: string, mimeType: string): Promise<void> {
    await this.client.send(
      new CopyObjectCommand({
        Bucket: this.bucket,
        CopySource: `${this.bucket}/${sourceKey}`,
        Key: destinationKey,
        ContentType: mimeType,
      })
    );
    await this.deleteObject(sourceKey);
  }

  async deleteObject(key: string): Promise<void> {
    await this.client
      .send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        })
      )
      .catch(() => undefined);
  }
}

export const storageAdapter: StorageAdapter =
  env.STORAGE_DRIVER === 's3'
    ? new S3StorageAdapter()
    : new LocalStorageAdapter(env.LOCAL_STORAGE_DIR);

/**
 * Validates file content using magic bytes rather than trusting extension or browser MIME alone.
 */
export function detectVerifiedMimeType(
  buffer: Buffer,
  allowed: Array<'image/png' | 'image/jpeg' | 'image/webp' | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' | 'application/pdf'>
): string {
  if (buffer.length < 4) {
    throw badRequest('Uploaded file is empty or corrupted');
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    if (allowed.includes('image/png')) return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    if (allowed.includes('image/jpeg')) return 'image/jpeg';
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    if (allowed.includes('image/webp')) return 'image/webp';
  }

  // XLSX (ZIP): PK\x03\x04
  if (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  ) {
    const xlsxMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (allowed.includes(xlsxMime)) return xlsxMime;
  }

  // PDF: %PDF-
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    if (allowed.includes('application/pdf')) return 'application/pdf';
  }

  throw badRequest('Unsupported or invalid file content signature');
}

export function sanitizeFilename(filename: string): string {
  const base = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'file';
}

export async function savePrivateFile(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  purpose: FilePurpose;
  schoolId?: string | null;
  uploadedById?: string | null;
}) {
  const checksumSha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const safeName = sanitizeFilename(params.originalName);
  const scope = params.schoolId ?? 'platform';
  const storageKey = `${params.purpose.toLowerCase()}/${scope}/${crypto.randomUUID()}-${safeName}`;

  await storageAdapter.putObject(storageKey, params.buffer, params.mimeType);

  return prisma.storedFile.create({
    data: {
      schoolId: params.schoolId ?? null,
      uploadedById: params.uploadedById ?? null,
      purpose: params.purpose,
      originalName: safeName,
      mimeType: params.mimeType,
      sizeBytes: params.buffer.length,
      storageDriver: storageAdapter.driverName,
      storageKey,
      checksumSha256,
    },
  });
}
