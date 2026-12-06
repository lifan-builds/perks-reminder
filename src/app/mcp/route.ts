// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {
  getDefaultCatalogIndex,
  PERKS_REMINDER_SERVER_INFO,
  registerPerksTools,
} from '@perks-reminder/core';
import {
  buildWwwAuthenticateHeader,
  OAUTH_CORS_HEADERS,
  oauthJsonResponse,
  resolveOAuthIssuer,
  resolveRemoteMcpAuth,
} from '@/lib/oauth';
import { prisma } from '@/lib/prisma';
import { PrismaLedgerRepository } from '@/lib/prisma-ledger-repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const AUTH_REQUIRED_DESCRIPTION =
  'Authentication required. Connect via OAuth 2.1 or pass a Bearer Personal Access Token.';

function withMcpHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  for (const [key, value] of Object.entries(OAUTH_CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function unauthenticatedMcpResponse(request: Request): Response {
  const issuer = resolveOAuthIssuer(request);
  return oauthJsonResponse(
    {
      error: 'invalid_token',
      error_description: AUTH_REQUIRED_DESCRIPTION,
    },
    401,
    {
      'WWW-Authenticate': buildWwwAuthenticateHeader(issuer, {
        error: 'invalid_token',
        errorDescription: AUTH_REQUIRED_DESCRIPTION,
      }),
    }
  );
}

function insufficientScopeMcpResponse(request: Request, description: string): Response {
  const issuer = resolveOAuthIssuer(request);
  return oauthJsonResponse(
    {
      error: 'insufficient_scope',
      error_description: description,
    },
    403,
    {
      'WWW-Authenticate': buildWwwAuthenticateHeader(issuer, {
        error: 'insufficient_scope',
        errorDescription: description,
      }),
    }
  );
}

async function handleMcpRequest(request: Request): Promise<Response> {
  const auth = await resolveRemoteMcpAuth(request);
  if (!auth) {
    return unauthenticatedMcpResponse(request);
  }

  const canUseMcpTools =
    auth.scopes.includes('mcp:tools') ||
    (auth.scopes.includes('ledger:read') && auth.scopes.includes('ledger:write'));
  if (request.method === 'POST' && !canUseMcpTools) {
    return insufficientScopeMcpResponse(
      request,
      'Token requires mcp:tools (or ledger:read and ledger:write) scope to invoke Remote MCP tools.'
    );
  }

  const server = new McpServer(PERKS_REMINDER_SERVER_INFO);
  registerPerksTools(server, {
    repo: new PrismaLedgerRepository(prisma, auth.userId),
    catalog: getDefaultCatalogIndex(),
    clientName: auth.clientName,
  });

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    return withMcpHeaders(response);
  } catch (error) {
    console.error('[mcp] Unexpected Streamable HTTP error:', error);
    return oauthJsonResponse(
      {
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message: 'Internal server error handling MCP request.',
        },
        id: null,
      },
      500
    );
  } finally {
    await Promise.allSettled([transport.close(), server.close()]);
  }
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      ...OAUTH_CORS_HEADERS,
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST(request: Request) {
  return handleMcpRequest(request);
}

export async function GET(request: Request) {
  return handleMcpRequest(request);
}

export async function DELETE(request: Request) {
  return handleMcpRequest(request);
}
