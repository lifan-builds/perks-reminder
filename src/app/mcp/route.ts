// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { revalidatePath } from 'next/cache';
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

function resolveResourceMetadataPath(request: Request): string {
  try {
    const pathname = new URL(request.url).pathname.replace(/\/+$/, '');
    if (pathname === '/api/mcp') {
      return '/.well-known/oauth-protected-resource/api/mcp';
    }
  } catch {
    // fallback to default root metadata path
  }
  return '/.well-known/oauth-protected-resource';
}

function revalidateDashboardPathsBestEffort(): void {
  try {
    revalidatePath('/benefits');
    revalidatePath('/cards');
    revalidatePath('/cards/calendar');
    revalidatePath('/settings/benefit-tracking');
  } catch {
    // Outside a Next.js request lifecycle (e.g. direct unit tests).
  }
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
        resourceMetadataPath: resolveResourceMetadataPath(request),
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
        resourceMetadataPath: resolveResourceMetadataPath(request),
      }),
    }
  );
}

/**
 * In stateless JSON-response mode (`enableJsonResponse: true`), some cloud agent
 * HTTP clients and proxies send `Accept: application/json`, `Accept: *\/*`, or omit
 * `Accept` instead of listing both `application/json` and `text/event-stream`.
 * Normalize JSON-accepting POST requests so the SDK does not reject them with 406.
 */
function normalizeStatelessPostRequest(request: Request): Request {
  const accept = (request.headers.get('accept') ?? '').toLowerCase();
  const hasJson = accept.includes('application/json');
  const hasSse = accept.includes('text/event-stream');
  if (hasJson && hasSse) {
    return request;
  }
  const allowsJson = !accept || accept.includes('*/*') || hasJson;
  if (!allowsJson) {
    return request;
  }

  const headers = new Headers(request.headers);
  headers.set('accept', 'application/json, text/event-stream');
  const init: RequestInit & { duplex?: 'half' } = {
    method: request.method,
    headers,
    body: request.body,
    ...(request.body ? { duplex: 'half' } : {}),
  };
  return new Request(request.url, init);
}

async function handleMcpRequest(request: Request): Promise<Response> {
  const auth = await resolveRemoteMcpAuth(request);
  if (!auth) {
    return unauthenticatedMcpResponse(request);
  }

  // Per MCP Streamable HTTP spec (2025-03-26 / 2025-06-18), a stateless server
  // without server-initiated SSE streams returns 405 Method Not Allowed on GET.
  if (request.method === 'GET') {
    return oauthJsonResponse(
      {
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Method Not Allowed: this stateless MCP endpoint responds to POST JSON-RPC requests.',
        },
        id: null,
      },
      405,
      { Allow: 'POST, DELETE, OPTIONS' }
    );
  }

  // Clean stateless session teardown without constructing a transport.
  if (request.method === 'DELETE') {
    return new Response(null, {
      status: 204,
      headers: {
        ...OAUTH_CORS_HEADERS,
        'Cache-Control': 'no-store',
      },
    });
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
    const normalizedRequest =
      request.method === 'POST' ? normalizeStatelessPostRequest(request) : request;
    const response = await transport.handleRequest(normalizedRequest);
    if (request.method === 'POST' && response.ok) {
      revalidateDashboardPathsBestEffort();
    }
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
