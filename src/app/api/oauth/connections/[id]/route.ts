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
  context: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json(
      { error: 'Authentication required' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json(
      { error: 'Missing connection id' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const now = new Date();
  const updated = await prisma.oAuthToken.updateMany({
    where: {
      id,
      userId: session.user.id,
      revokedAt: null,
    },
    data: { revokedAt: now },
  });

  if (updated.count === 0) {
    const existing = await prisma.oAuthToken.findFirst({
      where: { id, userId: session.user.id },
      select: { id: true, revokedAt: true },
    });
    if (!existing) {
      return NextResponse.json(
        { error: 'Connection not found' },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }
    return NextResponse.json(
      { id: existing.id, revokedAt: existing.revokedAt?.toISOString() ?? now.toISOString() },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    { id, revokedAt: now.toISOString() },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
