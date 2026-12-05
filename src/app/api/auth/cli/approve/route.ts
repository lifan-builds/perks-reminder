// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  DEFAULT_PAT_SCOPES,
  encryptPendingToken,
  generatePersonalAccessToken,
  NO_STORE_HEADERS,
  normalizeUserCode,
  sanitizeClientName,
} from '@/lib/cli-auth';

export const dynamic = 'force-dynamic';

class SessionTransitionConflictError extends Error {
  constructor() {
    super('Authorization session is no longer pending.');
    this.name = 'SessionTransitionConflictError';
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json(
      { error: 'Sign in through the browser to approve CLI access.' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  let body: { userCode?: unknown; tokenName?: unknown };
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
        userCode: true,
        clientName: true,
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

    const tokenName =
      typeof body.tokenName === 'string' && body.tokenName.trim().length > 0
        ? sanitizeClientName(body.tokenName)
        : authSession.clientName;

    const generated = generatePersonalAccessToken();
    const encryptedToken = encryptPendingToken(generated.token);
    const scopes = [...DEFAULT_PAT_SCOPES];

    const createdToken = await prisma.$transaction(async (tx) => {
      const pat = await tx.personalAccessToken.create({
        data: {
          userId: session.user.id,
          name: tokenName,
          tokenPrefix: generated.tokenPrefix,
          tokenHash: generated.tokenHash,
          scopes,
        },
        select: {
          id: true,
          name: true,
          tokenPrefix: true,
          scopes: true,
        },
      });

      const updated = await tx.cliAuthSession.updateMany({
        where: {
          id: authSession.id,
          status: 'PENDING',
          expiresAt: { gt: now },
        },
        data: {
          status: 'APPROVED',
          userId: session.user.id,
          issuedTokenId: pat.id,
          issuedTokenEncrypted: encryptedToken,
          approvedAt: now,
        },
      });

      if (updated.count !== 1) {
        throw new SessionTransitionConflictError();
      }

      return pat;
    });

    return NextResponse.json(
      {
        status: 'approved',
        tokenId: createdToken.id,
        tokenName: createdToken.name,
        tokenPrefix: createdToken.tokenPrefix,
        scopes: createdToken.scopes,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (error instanceof SessionTransitionConflictError) {
      return NextResponse.json(
        { error: 'This authorization request has already been handled or expired.' },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }
    console.error('CLI auth approve error:', error);
    return NextResponse.json(
      { error: 'Could not approve CLI authorization.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
