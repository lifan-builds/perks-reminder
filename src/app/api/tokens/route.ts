// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { NO_STORE_HEADERS } from '@/lib/cli-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json(
      { error: 'Not authenticated' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const tokens = await prisma.personalAccessToken.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        tokenPrefix: true,
        scopes: true,
        lastUsedAt: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });

    return NextResponse.json(
      { tokens },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error('List personal access tokens error:', error);
    return NextResponse.json(
      { error: 'Could not load personal access tokens.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
