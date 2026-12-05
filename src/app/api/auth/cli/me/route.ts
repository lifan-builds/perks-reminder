// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { NO_STORE_HEADERS, resolveBearerPat } from '@/lib/cli-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const pat = await resolveBearerPat(request);
  if (!pat) {
    return NextResponse.json(
      { error: 'Not authenticated' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      email: pat.email,
      name: pat.name,
      tokenName: pat.tokenName,
      tokenPrefix: pat.tokenPrefix,
      scopes: pat.scopes,
      createdAt: pat.tokenCreatedAt.toISOString(),
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
