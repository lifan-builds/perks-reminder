// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { Metadata } from 'next';
import { getServerSession } from 'next-auth/next';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import AgentsSettingsClient, {
  type SerializedOAuthConnection,
  type SerializedPersonalAccessToken,
} from './AgentsSettingsClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Agents & CLI - Settings',
  description:
    'Connect cloud and local AI agents via Remote MCP (OAuth 2.1) or Local CLI, and manage access tokens.',
  alternates: {
    canonical: '/settings/agents',
  },
};

export default async function AgentsSettingsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    redirect('/auth/signin?callbackUrl=%2Fsettings%2Fagents');
  }

  const [patRows, oauthRows] = await Promise.all([
    prisma.personalAccessToken.findMany({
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
    }),
    prisma.oAuthToken.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: 'desc' },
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
    }),
  ]);

  const initialTokens: SerializedPersonalAccessToken[] = patRows.map((token) => ({
    id: token.id,
    name: token.name,
    tokenPrefix: token.tokenPrefix,
    scopes: token.scopes,
    lastUsedAt: token.lastUsedAt ? token.lastUsedAt.toISOString() : null,
    expiresAt: token.expiresAt ? token.expiresAt.toISOString() : null,
    revokedAt: token.revokedAt ? token.revokedAt.toISOString() : null,
    createdAt: token.createdAt.toISOString(),
  }));

  const initialConnections: SerializedOAuthConnection[] = oauthRows.map((row) => ({
    id: row.id,
    clientId: row.clientId,
    clientName: row.client.clientName,
    tokenPrefix: row.accessTokenPrefix,
    scopes: row.scope.split(/\s+/).filter(Boolean),
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    accessExpiresAt: row.accessExpiresAt.toISOString(),
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  }));

  return (
    <AgentsSettingsClient
      initialTokens={initialTokens}
      initialConnections={initialConnections}
    />
  );
}
