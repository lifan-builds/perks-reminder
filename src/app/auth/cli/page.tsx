// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { Metadata } from 'next';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { normalizeUserCode } from '@/lib/cli-auth';
import CliAuthApprovalClient, { type CliSessionView } from './CliAuthApprovalClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Authorize CLI & Agent Access',
  description: 'Approve or deny Perks Reminder CLI and AI agent access to your ledger.',
  robots: { index: false, follow: false },
};

async function loadCliSessionView(rawCode: string, normalizedCode: string | null): Promise<CliSessionView> {
  if (!rawCode) {
    return { kind: 'missing_code' };
  }
  if (!normalizedCode) {
    return { kind: 'not_found', enteredCode: rawCode };
  }

  const authSession = await prisma.cliAuthSession.findUnique({
    where: { userCode: normalizedCode },
    select: {
      userCode: true,
      clientName: true,
      status: true,
      expiresAt: true,
    },
  });

  if (!authSession) {
    return { kind: 'not_found', enteredCode: normalizedCode };
  }

  const nowMs = Date.now();
  const effectiveStatus =
    (authSession.status === 'PENDING' || authSession.status === 'APPROVED') &&
    authSession.expiresAt.getTime() <= nowMs
      ? 'EXPIRED'
      : authSession.status;

  return {
    kind: 'session',
    userCode: authSession.userCode,
    clientName: authSession.clientName,
    status: effectiveStatus,
    expiresAtIso: authSession.expiresAt.toISOString(),
  };
}

export default async function CliAuthPage({
  searchParams,
}: {
  searchParams?: Promise<{ code?: string | string[] }>;
}) {
  const resolvedParams = searchParams ? await searchParams : {};
  const rawCode = typeof resolvedParams.code === 'string' ? resolvedParams.code.trim() : '';
  const normalizedCode = rawCode ? normalizeUserCode(rawCode) : null;

  const [session, sessionView] = await Promise.all([
    getServerSession(authOptions),
    loadCliSessionView(rawCode, normalizedCode),
  ]);

  const signedInUser = session?.user?.id
    ? {
        email: session.user.email ?? '',
        name: session.user.name ?? null,
      }
    : null;

  return (
    <CliAuthApprovalClient
      initialCode={normalizedCode ?? rawCode}
      sessionView={sessionView}
      signedInUser={signedInUser}
    />
  );
}
