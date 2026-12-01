// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { prisma } from './prisma';
import crypto from 'crypto';

export const HASHED_TOKEN_PREFIX = 'sha256:';

function generateToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashToken(token: string): string {
  return `${HASHED_TOKEN_PREFIX}${crypto.createHash('sha256').update(token).digest('hex')}`;
}

export function isHashedToken(token: string): boolean {
  return token.startsWith(HASHED_TOKEN_PREFIX);
}

export async function createVerificationToken(email: string): Promise<string> {
  const token = generateToken();
  const tokenHash = hashToken(token);
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

  // Delete any existing tokens for this email
  await prisma.emailVerificationToken.deleteMany({
    where: { email },
  });

  await prisma.emailVerificationToken.create({
    data: { email, token: tokenHash, expires },
  });

  return token;
}

export async function createPasswordResetToken(email: string): Promise<string> {
  const token = generateToken();
  const tokenHash = hashToken(token);
  const expires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  await prisma.passwordResetToken.deleteMany({
    where: { email },
  });

  await prisma.passwordResetToken.create({
    data: { email, token: tokenHash, expires },
  });

  return token;
}

export async function findEmailVerificationToken(rawToken: string) {
  const hashed = await prisma.emailVerificationToken.findUnique({
    where: { token: hashToken(rawToken) },
  });
  if (hashed || isHashedToken(rawToken)) {
    return hashed;
  }
  return prisma.emailVerificationToken.findUnique({
    where: { token: rawToken },
  });
}

export async function findPasswordResetToken(rawToken: string) {
  const hashed = await prisma.passwordResetToken.findUnique({
    where: { token: hashToken(rawToken) },
  });
  if (hashed || isHashedToken(rawToken)) {
    return hashed;
  }
  return prisma.passwordResetToken.findUnique({
    where: { token: rawToken },
  });
}
