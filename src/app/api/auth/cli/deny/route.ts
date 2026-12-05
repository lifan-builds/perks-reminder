// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { NO_STORE_HEADERS, normalizeUserCode } from '@/lib/cli-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json(
      { error: 'Sign in through the browser to manage this authorization request.' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  let body: { userCode?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const userCode = normalizeUserCode(body?.userCode);
  if (!userCode) {
    return NextResponse.json(
      { error: 'Enter a valid 8-character authorization code.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const authSession = await prisma.cliAuthSession.findUnique({
      where: { userCode },
      select: {
        id: true,
        status: true,
        expiresAt: true,
      },
    });

    if (!authSession) {
      return NextResponse.json(
        { error: 'Authorization code not found.' },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    const now = new Date();
    if (authSession.status !== 'PENDING') {
      return NextResponse.json(
        {
          error: 'This authorization request has already been handled.',
          status: authSession.status.toLowerCase(),
        },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }

    if (authSession.expiresAt.getTime() <= now.getTime()) {
      await prisma.cliAuthSession
        .updateMany({
          where: { id: authSession.id, status: 'PENDING' },
          data: { status: 'EXPIRED', issuedTokenEncrypted: null },
        })
        .catch(() => {});
      return NextResponse.json(
        { error: 'This authorization code has expired.', status: 'expired' },
        { status: 410, headers: NO_STORE_HEADERS },
      );
    }

    const updated = await prisma.cliAuthSession.updateMany({
      where: {
        id: authSession.id,
        status: 'PENDING',
        expiresAt: { gt: now },
      },
      data: {
        status: 'DENIED',
        userId: session.user.id,
        issuedTokenEncrypted: null,
      },
    });

    if (updated.count !== 1) {
      return NextResponse.json(
        { error: 'This authorization request has already been handled or expired.' },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      { status: 'denied' },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error('CLI auth deny error:', error);
    return NextResponse.json(
      { error: 'Could not deny CLI authorization.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
