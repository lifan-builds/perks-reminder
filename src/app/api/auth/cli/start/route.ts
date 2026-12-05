// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  checkCliStartRateLimit,
  CLI_AUTH_POLL_INTERVAL_SECONDS,
  CLI_AUTH_TTL_SECONDS,
  generateDeviceCode,
  generateUserCode,
  NO_STORE_HEADERS,
  resolveCliVerificationOrigin,
  sanitizeClientName,
} from '@/lib/cli-auth';

export const dynamic = 'force-dynamic';

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

export async function POST(request: Request) {
  const rate = checkCliStartRateLimit(request);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many login requests. Please try again shortly.' },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          'Retry-After': String(rate.retryAfterSeconds ?? 60),
        },
      },
    );
  }

  let rawClientName: unknown;
  try {
    const rawBody = await request.text();
    if (rawBody.trim().length > 0) {
      const parsed: unknown = JSON.parse(rawBody);
      if (parsed && typeof parsed === 'object' && 'clientName' in parsed) {
        rawClientName = (parsed as { clientName?: unknown }).clientName;
      }
    }
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const clientName = sanitizeClientName(rawClientName);
  const expiresAt = new Date(Date.now() + CLI_AUTH_TTL_SECONDS * 1000);
  const origin = resolveCliVerificationOrigin(request);

  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { deviceCode, deviceCodeHash } = generateDeviceCode();
      const userCode = generateUserCode();

      try {
        await prisma.cliAuthSession.create({
          data: {
            userCode,
            deviceCodeHash,
            clientName,
            status: 'PENDING',
            expiresAt,
          },
        });

        const verificationUrl = `${origin}/auth/cli?code=${encodeURIComponent(userCode)}`;
        return NextResponse.json(
          {
            deviceCode,
            userCode,
            verificationUrl,
            expiresIn: CLI_AUTH_TTL_SECONDS,
            intervalSeconds: CLI_AUTH_POLL_INTERVAL_SECONDS,
          },
          { status: 200, headers: NO_STORE_HEADERS },
        );
      } catch (error) {
        if (isUniqueConstraintError(error) && attempt < 2) {
          continue;
        }
        throw error;
      }
    }

    return NextResponse.json(
      { error: 'Unable to allocate authorization code. Please retry.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error('CLI auth start error:', error);
    return NextResponse.json(
      { error: 'Could not start CLI authentication.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
