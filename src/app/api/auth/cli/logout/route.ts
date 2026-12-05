// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { NO_STORE_HEADERS, resolveBearerPat } from '@/lib/cli-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const pat = await resolveBearerPat(request);
  if (!pat) {
    return NextResponse.json(
      { error: 'Not authenticated' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  try {
    await prisma.personalAccessToken.updateMany({
      where: {
        id: pat.tokenId,
        userId: pat.userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    return NextResponse.json(
      {
        status: 'revoked',
        tokenPrefix: pat.tokenPrefix,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error('CLI auth logout error:', error);
    return NextResponse.json(
      { error: 'Could not revoke token.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
