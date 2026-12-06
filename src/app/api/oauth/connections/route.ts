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
      { error: 'Authentication required' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const tokens = await prisma.oAuthToken.findMany({
    where: { userId: session.user.id },
    orderBy: [{ createdAt: 'desc' }],
    select: {
      id: true,
      clientId: true,
      accessTokenPrefix: true,
      scope: true,
      lastUsedAt: true,
      accessExpiresAt: true,
      revokedAt: true,
      createdAt: true,
      client: {
        select: {
          clientName: true,
        },
      },
    },
  });

  return NextResponse.json(
    {
      connections: tokens.map((row) => ({
        id: row.id,
        clientId: row.clientId,
        clientName: row.client.clientName,
        tokenPrefix: row.accessTokenPrefix,
        scopes: row.scope.split(/\s+/).filter(Boolean),
        lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
        accessExpiresAt: row.accessExpiresAt.toISOString(),
        revokedAt: row.revokedAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
