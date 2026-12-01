// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { prisma } from '@/lib/prisma';
import {
  HASHED_TOKEN_PREFIX,
  createPasswordResetToken,
  createVerificationToken,
  findEmailVerificationToken,
  findPasswordResetToken,
  hashToken,
} from '../tokens';

jest.mock('@/lib/prisma', () => ({
  prisma: {
    emailVerificationToken: {
      deleteMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    passwordResetToken: {
      deleteMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
    },
  },
}));

describe('auth token hashing and lookup', () => {
  beforeEach(() => jest.clearAllMocks());

  it('stores SHA-256 hashed verification tokens while returning the raw token', async () => {
    const rawToken = await createVerificationToken('user@example.com');

    expect(rawToken).toMatch(/^[a-f0-9]{64}$/);
    expect(prisma.emailVerificationToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: 'user@example.com',
        token: hashToken(rawToken),
      }),
    });
    const storedToken = (prisma.emailVerificationToken.create as jest.Mock).mock.calls[0][0].data.token;
    expect(storedToken.startsWith(HASHED_TOKEN_PREFIX)).toBe(true);
    expect(storedToken).not.toBe(rawToken);
  });

  it('stores SHA-256 hashed password reset tokens while returning the raw token', async () => {
    const rawToken = await createPasswordResetToken('user@example.com');

    expect(rawToken).toMatch(/^[a-f0-9]{64}$/);
    expect(prisma.passwordResetToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: 'user@example.com',
        token: hashToken(rawToken),
      }),
    });
  });

  it('finds hashed tokens first, falls back to legacy unhashed tokens, and rejects raw sha256 hashes', async () => {
    const raw = 'a'.repeat(64);
    const hashed = hashToken(raw);
    const record = { id: 'tok-1', email: 'user@example.com', token: hashed, expires: new Date() };

    (prisma.emailVerificationToken.findUnique as jest.Mock).mockResolvedValueOnce(record);
    await expect(findEmailVerificationToken(raw)).resolves.toEqual(record);
    expect(prisma.emailVerificationToken.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.emailVerificationToken.findUnique).toHaveBeenCalledWith({
      where: { token: hashed },
    });

    // Legacy fallback for in-flight unhashed token
    jest.clearAllMocks();
    const legacyRecord = { id: 'tok-legacy', email: 'user@example.com', token: raw, expires: new Date() };
    (prisma.passwordResetToken.findUnique as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(legacyRecord);
    await expect(findPasswordResetToken(raw)).resolves.toEqual(legacyRecord);
    expect(prisma.passwordResetToken.findUnique).toHaveBeenNthCalledWith(1, {
      where: { token: hashed },
    });
    expect(prisma.passwordResetToken.findUnique).toHaveBeenNthCalledWith(2, {
      where: { token: raw },
    });

    // Reject a leaked sha256:... DB value submitted directly
    jest.clearAllMocks();
    (prisma.emailVerificationToken.findUnique as jest.Mock).mockResolvedValueOnce(null);
    await expect(findEmailVerificationToken(hashed)).resolves.toBeNull();
    expect(prisma.emailVerificationToken.findUnique).toHaveBeenCalledTimes(1);
  });
});
