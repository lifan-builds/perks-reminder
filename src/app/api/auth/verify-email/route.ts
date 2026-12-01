// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { findEmailVerificationToken } from '@/lib/tokens';

function isPrismaNotFoundError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2025'
  );
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get('token');

    if (!token) {
      return NextResponse.json({ error: 'Missing token' }, { status: 400 });
    }

    const verificationToken = await findEmailVerificationToken(token);

    if (!verificationToken) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 400 });
    }

    const now = new Date();
    if (verificationToken.expires <= now) {
      await prisma.emailVerificationToken.deleteMany({
        where: { id: verificationToken.id },
      });
      return NextResponse.json({ error: 'Token has expired' }, { status: 400 });
    }

    const verificationResult = await prisma.$transaction(async (transaction) => {
      const claimTime = new Date();
      const { count } = await transaction.emailVerificationToken.deleteMany({
        where: { id: verificationToken.id, expires: { gt: claimTime } },
      });

      if (count !== 1) {
        return verificationToken.expires <= claimTime ? 'expired' : 'already_used';
      }

      const updated = await transaction.user.updateMany({
        where: { email: verificationToken.email },
        data: { emailVerified: claimTime },
      });

      if (updated.count === 0) {
        return 'invalid';
      }

      return 'verified';
    });

    if (verificationResult === 'expired') {
      return NextResponse.json({ error: 'Token has expired' }, { status: 400 });
    }

    if (verificationResult !== 'verified') {
      return NextResponse.json(
        { error: 'Invalid or already used token' },
        { status: 400 }
      );
    }

    return NextResponse.json({ message: 'Email verified successfully' });
  } catch (error) {
    if (isPrismaNotFoundError(error)) {
      return NextResponse.json(
        { error: 'Invalid or already used token' },
        { status: 400 }
      );
    }
    console.error('Verification error:', error);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}
