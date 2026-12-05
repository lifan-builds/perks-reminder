// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hashToken } from '@/lib/tokens';
import {
  decryptPendingToken,
  NO_STORE_HEADERS,
  PAT_DISPLAY_PREFIX_LENGTH,
} from '@/lib/cli-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let body: { deviceCode?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const deviceCode = typeof body?.deviceCode === 'string' ? body.deviceCode.trim() : '';
  if (!deviceCode || deviceCode.length > 256) {
    return NextResponse.json(
      { error: 'Missing or invalid deviceCode.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const deviceCodeHash = hashToken(deviceCode);
    const authSession = await prisma.cliAuthSession.findUnique({
      where: { deviceCodeHash },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        issuedTokenEncrypted: true,
        user: {
          select: {
            email: true,
            name: true,
          },
        },
      },
    });

    if (!authSession) {
      return NextResponse.json(
        { status: 'not_found', error: 'Invalid device code.' },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    if (authSession.status === 'CONSUMED') {
      return NextResponse.json(
        { status: 'consumed' },
        { status: 410, headers: NO_STORE_HEADERS },
      );
    }

    if (authSession.status === 'DENIED') {
      return NextResponse.json(
        { status: 'denied' },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }

    if (authSession.status === 'EXPIRED') {
      return NextResponse.json(
        { status: 'expired' },
        { status: 410, headers: NO_STORE_HEADERS },
      );
    }

    const now = new Date();
    if (authSession.expiresAt.getTime() <= now.getTime()) {
      await prisma.cliAuthSession
        .updateMany({
          where: {
            id: authSession.id,
            status: { in: ['PENDING', 'APPROVED'] },
          },
          data: {
            status: 'EXPIRED',
            issuedTokenEncrypted: null,
          },
        })
        .catch(() => {});

      return NextResponse.json(
        { status: 'expired' },
        { status: 410, headers: NO_STORE_HEADERS },
      );
    }

    if (authSession.status === 'PENDING') {
      return NextResponse.json(
        { status: 'pending' },
        { status: 202, headers: NO_STORE_HEADERS },
      );
    }

    if (!authSession.issuedTokenEncrypted || !authSession.user) {
      return NextResponse.json(
        { status: 'consumed' },
        { status: 410, headers: NO_STORE_HEADERS },
      );
    }

    const claimed = await prisma.cliAuthSession.updateMany({
      where: {
        id: authSession.id,
        status: 'APPROVED',
        expiresAt: { gt: now },
      },
      data: {
        status: 'CONSUMED',
        issuedTokenEncrypted: null,
        consumedAt: now,
      },
    });

    if (claimed.count !== 1) {
      return NextResponse.json(
        { status: 'consumed' },
        { status: 410, headers: NO_STORE_HEADERS },
      );
    }

    const token = decryptPendingToken(authSession.issuedTokenEncrypted);
    const tokenPrefix = token.slice(0, PAT_DISPLAY_PREFIX_LENGTH);

    return NextResponse.json(
      {
        status: 'approved',
        token,
        tokenPrefix,
        user: {
          email: authSession.user.email,
          name: authSession.user.name,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error('CLI auth poll error:', error);
    return NextResponse.json(
      { error: 'Could not poll CLI authorization status.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
