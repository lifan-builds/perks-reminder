// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { NO_STORE_HEADERS } from '@/lib/cli-auth';

export const dynamic = 'force-dynamic';

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json(
      { error: 'Not authenticated' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const { id } = await params;
  if (!id || typeof id !== 'string') {
    return NextResponse.json(
      { error: 'Invalid token ID' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const existing = await prisma.personalAccessToken.findFirst({
      where: {
        id,
        userId: session.user.id,
      },
      select: {
        id: true,
        revokedAt: true,
      },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Token not found' },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    if (!existing.revokedAt) {
      await prisma.personalAccessToken.updateMany({
        where: {
          id: existing.id,
          userId: session.user.id,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });
    }

    return NextResponse.json(
      { id: existing.id, revoked: true },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error('Revoke personal access token error:', error);
    return NextResponse.json(
      { error: 'Could not revoke token.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
