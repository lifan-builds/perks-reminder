// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  generatePersonalAccessToken,
  NO_STORE_HEADERS,
  sanitizeClientName,
} from '@/lib/cli-auth';

export const dynamic = 'force-dynamic';

const MAX_ACTIVE_PATS_PER_USER = 25;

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

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json(
      { error: 'Not authenticated' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  let body: { name?: unknown } = {};
  try {
    const raw = await request.json();
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      body = raw as { name?: unknown };
    }
  } catch {
    // Allow empty body with default name.
  }

  try {
    const activeCount = await prisma.personalAccessToken.count({
      where: { userId: session.user.id, revokedAt: null },
    });
    if (activeCount >= MAX_ACTIVE_PATS_PER_USER) {
      return NextResponse.json(
        {
          error: `You already have ${MAX_ACTIVE_PATS_PER_USER} active tokens. Revoke an unused token before creating a new one.`,
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const name = sanitizeClientName(
      typeof body.name === 'string' && body.name.trim() ? body.name : 'Cloud Agent Token',
    );
    const generated = generatePersonalAccessToken();

    const created = await prisma.personalAccessToken.create({
      data: {
        userId: session.user.id,
        name,
        tokenPrefix: generated.tokenPrefix,
        tokenHash: generated.tokenHash,
        scopes: ['mcp:tools', 'ledger:read', 'ledger:write'],
      },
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
      {
        token: generated.token,
        record: {
          ...created,
          lastUsedAt: created.lastUsedAt?.toISOString() ?? null,
          expiresAt: created.expiresAt?.toISOString() ?? null,
          revokedAt: created.revokedAt?.toISOString() ?? null,
          createdAt: created.createdAt.toISOString(),
        },
      },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error('Create personal access token error:', error);
    return NextResponse.json(
      { error: 'Could not create personal access token.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
