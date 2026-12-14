import { describe, expect, it, vi } from 'vitest';
import { createSignedFileToken, verifySignedFileToken } from './session.js';

describe('signed file tokens', () => {
  it('round-trips a valid token', () => {
    const t = createSignedFileToken({ fileId: 'f1', userId: 'u1' });
    expect(verifySignedFileToken(t)).toMatchObject({ fileId: 'f1', userId: 'u1' });
  });
  it('rejects tampered payloads and signatures', () => {
    const t = createSignedFileToken({ fileId: 'f1', userId: 'u1' });
    const [data, sig] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ fileId: 'f2', userId: 'u1', exp: 9999999999 })).toString('base64url');
    expect(verifySignedFileToken(`${forged}.${sig}`)).toBeNull();
    expect(verifySignedFileToken(`${data}.bad`)).toBeNull();
    expect(verifySignedFileToken('garbage')).toBeNull();
  });
  it('rejects expired tokens', () => {
    vi.useFakeTimers();
    const t = createSignedFileToken({ fileId: 'f1', userId: 'u1', expiresInSeconds: 60 });
    vi.advanceTimersByTime(61_000);
    expect(verifySignedFileToken(t)).toBeNull();
    vi.useRealTimers();
  });
});
