// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { Metadata } from 'next';
import { getServerSession } from 'next-auth/next';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import AgentsSettingsClient, { type SerializedPersonalAccessToken } from './AgentsSettingsClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Agents & CLI - Settings',
  description: 'Connect AI agents, copy MCP setup snippets, and manage Personal Access Tokens.',
  alternates: {
    canonical: '/settings/agents',
  },
};

export default async function AgentsSettingsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect('/auth/signin?callbackUrl=%2Fsettings%2Fagents');
  }

  const rows = await prisma.personalAccessToken.findMany({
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

  const initialTokens: SerializedPersonalAccessToken[] = rows.map((token) => ({
    id: token.id,
    name: token.name,
    tokenPrefix: token.tokenPrefix,
    scopes: token.scopes,
    lastUsedAt: token.lastUsedAt ? token.lastUsedAt.toISOString() : null,
    expiresAt: token.expiresAt ? token.expiresAt.toISOString() : null,
    revokedAt: token.revokedAt ? token.revokedAt.toISOString() : null,
    createdAt: token.createdAt.toISOString(),
  }));

  return <AgentsSettingsClient initialTokens={initialTokens} />;
}
