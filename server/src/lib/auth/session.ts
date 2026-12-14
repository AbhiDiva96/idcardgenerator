import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { env } from '../../config/env.js';
import { prisma } from '../db/prisma.js';

export const SESSION_COOKIE_NAME = 'sms_session';

export function hashSessionToken(rawToken: string): string {
  return crypto
    .createHmac('sha256', env.SESSION_SECRET)
    .update(rawToken)
    .digest('hex');
}

export async function createUserSession(
  userId: string,
  req: Request
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      userAgent: req.get('user-agent')?.slice(0, 255) ?? null,
      ipAddress: req.ip ?? null,
    },
  });

  return { rawToken, expiresAt };
}

export function setSessionCookie(res: Response, rawToken: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    expires: expiresAt,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
  });
}

export async function revokeSessionByToken(rawToken: string): Promise<void> {
  const tokenHash = hashSessionToken(rawToken);
  await prisma.session.deleteMany({
    where: { tokenHash },
  });
}

export function createSignedFileToken(payload: {
  fileId: string;
  userId: string;
  expiresInSeconds?: number;
}): string {
  const exp = Math.floor(Date.now() / 1000) + (payload.expiresInSeconds ?? 120);
  const data = Buffer.from(
    JSON.stringify({ fileId: payload.fileId, userId: payload.userId, exp }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', env.FILE_SIGNING_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

export function verifySignedFileToken(
  token: string
): { fileId: string; userId: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', env.FILE_SIGNING_SECRET)
    .update(data)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as {
      fileId: string;
      userId: string;
      exp: number;
    };
    if (!parsed.fileId || !parsed.userId || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
