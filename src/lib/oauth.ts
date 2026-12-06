// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import crypto from 'node:crypto';
import { prisma } from './prisma';
import { hashToken } from './tokens';
import {
  NO_STORE_HEADERS,
  resolveBearerPat,
  resolveCliVerificationOrigin,
  sanitizeClientName,
} from './cli-auth';

export const OAUTH_ACCESS_TOKEN_PREFIX = 'pr_oat_';
export const OAUTH_REFRESH_TOKEN_PREFIX = 'pr_ort_';
export const OAUTH_CLIENT_ID_PREFIX = 'pr_cli_';
export const OAUTH_AUTH_CODE_PREFIX = 'pr_ac_';
export const OAUTH_DISPLAY_PREFIX_LENGTH = 12;

export const OAUTH_ACCESS_TOKEN_TTL_SECONDS = 3600; // 1 hour
export const OAUTH_REFRESH_TOKEN_TTL_SECONDS = 90 * 24 * 3600; // 90 days
export const OAUTH_AUTH_CODE_TTL_SECONDS = 300; // 5 minutes
export const OAUTH_SUPPORTED_SCOPES = ['mcp:tools', 'ledger:read', 'ledger:write'] as const;
export const OAUTH_DEFAULT_SCOPE = OAUTH_SUPPORTED_SCOPES.join(' ');

const LAST_USED_UPDATE_INTERVAL_MS = 60_000;
const REGISTER_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const REGISTER_RATE_LIMIT_MAX_REQUESTS = 30;
const REGISTER_RATE_LIMIT_MAX_KEYS = 2_000;

const registerRateLimitBuckets = new Map<string, number[]>();

export const OAUTH_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, WWW-Authenticate',
};

export interface ResolvedRemoteMcpAuth {
  userId: string;
  email: string;
  name: string | null;
  authMethod: 'oauth' | 'pat';
  tokenId: string;
  clientId?: string;
  clientName: string;
  tokenPrefix: string;
  scopes: string[];
}

export class OAuthProtocolError extends Error {
  public readonly oauthError: string;
  public readonly statusCode: number;

  constructor(oauthError: string, message: string, statusCode = 400) {
    super(message);
    this.name = 'OAuthProtocolError';
    this.oauthError = oauthError;
    this.statusCode = statusCode;
  }
}

export function resolveOAuthIssuer(request?: Request): string {
  return resolveCliVerificationOrigin(request).replace(/\/$/, '');
}

export function buildProtectedResourceMetadata(origin: string, resourcePath = '/mcp') {
  const issuer = origin.replace(/\/$/, '');
  const normalizedPath = resourcePath.startsWith('/') ? resourcePath : `/${resourcePath}`;
  return {
    resource: `${issuer}${normalizedPath}`,
    authorization_servers: [issuer],
    bearer_methods_supported: ['header'],
    scopes_supported: [...OAUTH_SUPPORTED_SCOPES],
    resource_documentation: `${issuer}/onboarding.md`,
  };
}

export function buildAuthorizationServerMetadata(origin: string) {
  const issuer = origin.replace(/\/$/, '');
  return {
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/api/oauth/token`,
    registration_endpoint: `${issuer}/api/oauth/register`,
    revocation_endpoint: `${issuer}/api/oauth/revoke`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    scopes_supported: [...OAUTH_SUPPORTED_SCOPES],
    service_documentation: `${issuer}/onboarding.md`,
  };
}

export function buildWwwAuthenticateHeader(
  origin: string,
  opts?: { error?: string; errorDescription?: string; resourceMetadataPath?: string },
): string {
  const issuer = origin.replace(/\/$/, '');
  const metadataPath = opts?.resourceMetadataPath?.startsWith('/')
    ? opts.resourceMetadataPath
    : '/.well-known/oauth-protected-resource';
  const parts = [
    `resource_metadata="${issuer}${metadataPath}"`,
    `scope="${OAUTH_DEFAULT_SCOPE}"`,
  ];
  if (opts?.error) {
    parts.push(`error="${opts.error.replace(/"/g, '')}"`);
  }
  if (opts?.errorDescription) {
    parts.push(`error_description="${opts.errorDescription.replace(/"/g, "'")}"`);
  }
  return `Bearer ${parts.join(', ')}`;
}

function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]' || lower === '::1';
}

const DISALLOWED_REDIRECT_SCHEMES = new Set([
  'http:',
  'https:',
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
  'blob:',
  'about:',
  'ftp:',
  'ftps:',
  'ws:',
  'wss:',
  'mailto:',
  'tel:',
]);

export function isAllowedOAuthRedirectUri(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1024) return false;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.hash) return false;
  if (parsed.username || parsed.password) return false;

  if (parsed.protocol === 'https:') {
    return Boolean(parsed.hostname);
  }

  if (parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname)) {
    return true;
  }

  // RFC 8252 Section 7.1 private-use URI schemes for native desktop/mobile MCP apps
  // (e.g. cursor://..., claude://..., chatgpt://..., muse://..., com.example.app:/callback).
  if (
    !DISALLOWED_REDIRECT_SCHEMES.has(parsed.protocol) &&
    /^[a-z][a-z0-9+.-]*:$/.test(parsed.protocol) &&
    (Boolean(parsed.hostname) || parsed.pathname.startsWith('/'))
  ) {
    return true;
  }

  return false;
}

export function normalizeOAuthScopes(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    return OAUTH_DEFAULT_SCOPE;
  }
  const allowed = new Set<string>(OAUTH_SUPPORTED_SCOPES);
  const requested = raw
    .trim()
    .split(/\s+/)
    .filter((token) => allowed.has(token));
  if (requested.length === 0) {
    return OAUTH_DEFAULT_SCOPE;
  }
  return Array.from(new Set(requested)).join(' ');
}

export function normalizeResourceIndicator(
  raw: string | null | undefined,
  origin: string,
): string | null {
  if (!raw || !raw.trim()) return `${origin.replace(/\/$/, '')}/mcp`;
  let parsed: URL;
  let originUrl: URL;
  try {
    parsed = new URL(raw.trim());
    originUrl = new URL(origin);
  } catch {
    return null;
  }
  if (parsed.origin !== originUrl.origin) {
    return null;
  }
  const normalizedPath = parsed.pathname.replace(/\/+$/, '') || '/';
  if (normalizedPath === '/' || normalizedPath === '/mcp' || normalizedPath === '/api/mcp') {
    return `${originUrl.origin}/mcp`;
  }
  return null;
}

export function isValidCodeChallenge(challenge: unknown): challenge is string {
  if (typeof challenge !== 'string') return false;
  return /^[A-Za-z0-9\-_]{43,128}$/.test(challenge);
}

export function verifyPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(codeVerifier)) {
    return false;
  }
  const computed = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const computedBuf = Buffer.from(computed, 'utf8');
  const expectedBuf = Buffer.from(expectedChallenge, 'utf8');
  if (computedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(computedBuf, expectedBuf);
}

function generateOAuthSecret(prefix: string): {
  raw: string;
  prefix: string;
  hash: string;
} {
  const raw = `${prefix}${crypto.randomBytes(32).toString('base64url')}`;
  return {
    raw,
    prefix: raw.slice(0, OAUTH_DISPLAY_PREFIX_LENGTH),
    hash: hashToken(raw),
  };
}

function extractClientIp(request?: Request): string {
  const forwarded = request?.headers?.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return request?.headers?.get('x-real-ip')?.trim() || 'unknown';
}

export function checkOAuthRegisterRateLimit(
  request?: Request,
  nowMs = Date.now(),
): { allowed: boolean; retryAfterSeconds?: number } {
  const key = extractClientIp(request);
  const cutoff = nowMs - REGISTER_RATE_LIMIT_WINDOW_MS;

  if (
    registerRateLimitBuckets.size >= REGISTER_RATE_LIMIT_MAX_KEYS &&
    !registerRateLimitBuckets.has(key)
  ) {
    for (const [existingKey, timestamps] of registerRateLimitBuckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        registerRateLimitBuckets.delete(existingKey);
      } else {
        registerRateLimitBuckets.set(existingKey, fresh);
      }
    }
  }

  const recent = (registerRateLimitBuckets.get(key) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= REGISTER_RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterMs = Math.max(1_000, recent[0] + REGISTER_RATE_LIMIT_WINDOW_MS - nowMs);
    registerRateLimitBuckets.set(key, recent);
    return { allowed: false, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
  }

  recent.push(nowMs);
  registerRateLimitBuckets.set(key, recent);
  return { allowed: true };
}

export async function registerDynamicOAuthClient(body: Record<string, unknown>) {
  const rawRedirectUris = body.redirect_uris;
  if (!Array.isArray(rawRedirectUris) || rawRedirectUris.length === 0 || rawRedirectUris.length > 10) {
    throw new OAuthProtocolError(
      'invalid_redirect_uri',
      'redirect_uris must be a non-empty array of up to 10 valid HTTPS, loopback, or native app redirect URIs.',
    );
  }

  const redirectUris: string[] = [];
  for (const uri of rawRedirectUris) {
    if (!isAllowedOAuthRedirectUri(uri)) {
      throw new OAuthProtocolError(
        'invalid_redirect_uri',
        'Each redirect_uri must be a valid https:// URL, loopback URL (http://localhost / http://127.0.0.1), or native app URI scheme without fragments.',
      );
    }
    redirectUris.push(uri.trim());
  }

  const authMethodRaw =
    typeof body.token_endpoint_auth_method === 'string'
      ? body.token_endpoint_auth_method.trim()
      : 'none';
  if (
    authMethodRaw !== 'none' &&
    authMethodRaw !== 'client_secret_post' &&
    authMethodRaw !== 'client_secret_basic'
  ) {
    throw new OAuthProtocolError(
      'invalid_client_metadata',
      'Unsupported token_endpoint_auth_method. Supported: none, client_secret_post, client_secret_basic.',
    );
  }

  const clientName = sanitizeClientName(body.client_name ?? 'AI Agent');
  const scope = normalizeOAuthScopes(body.scope);
  const clientId = `${OAUTH_CLIENT_ID_PREFIX}${crypto.randomBytes(16).toString('base64url')}`;

  const needsSecret = authMethodRaw !== 'none';
  const generatedSecret = needsSecret ? generateOAuthSecret('pr_sec_') : null;

  const created = await prisma.oAuthClient.create({
    data: {
      clientId,
      clientName,
      clientSecretHash: generatedSecret?.hash ?? null,
      redirectUris: Array.from(new Set(redirectUris)),
      grantTypes: ['authorization_code', 'refresh_token'],
      responseTypes: ['code'],
      tokenEndpointAuthMethod: authMethodRaw,
      scope,
    },
  });

  return {
    client_id: created.clientId,
    ...(generatedSecret ? { client_secret: generatedSecret.raw, client_secret_expires_at: 0 } : {}),
    client_id_issued_at: Math.floor(created.createdAt.getTime() / 1000),
    client_name: created.clientName,
    redirect_uris: created.redirectUris,
    grant_types: created.grantTypes,
    response_types: created.responseTypes,
    token_endpoint_auth_method: created.tokenEndpointAuthMethod,
    scope: created.scope,
  };
}

export async function createOAuthAuthorizationCode(params: {
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: string;
  resource: string | null;
}): Promise<string> {
  const generated = generateOAuthSecret(OAUTH_AUTH_CODE_PREFIX);
  const expiresAt = new Date(Date.now() + OAUTH_AUTH_CODE_TTL_SECONDS * 1000);

  await prisma.oAuthAuthorizationCode.create({
    data: {
      codeHash: generated.hash,
      clientId: params.clientId,
      userId: params.userId,
      redirectUri: params.redirectUri,
      codeChallenge: params.codeChallenge,
      codeChallengeMethod: 'S256',
      scope: params.scope,
      resource: params.resource,
      expiresAt,
    },
  });

  return generated.raw;
}

function verifyClientSecretIfRequired(
  client: { tokenEndpointAuthMethod: string; clientSecretHash: string | null },
  suppliedSecret: string | null,
): void {
  if (client.tokenEndpointAuthMethod === 'none') return;
  if (!suppliedSecret || !client.clientSecretHash) {
    throw new OAuthProtocolError('invalid_client', 'Client authentication failed.', 401);
  }
  const suppliedHash = Buffer.from(hashToken(suppliedSecret), 'utf8');
  const storedHash = Buffer.from(client.clientSecretHash, 'utf8');
  if (suppliedHash.length !== storedHash.length || !crypto.timingSafeEqual(suppliedHash, storedHash)) {
    throw new OAuthProtocolError('invalid_client', 'Client authentication failed.', 401);
  }
}

export async function exchangeAuthorizationCode(params: {
  code: string;
  clientId: string;
  clientSecret: string | null;
  redirectUri: string;
  codeVerifier: string;
  resource?: string | null;
  origin: string;
}) {
  const client = await prisma.oAuthClient.findUnique({
    where: { clientId: params.clientId },
  });
  if (!client) {
    throw new OAuthProtocolError('invalid_client', 'Unknown OAuth client_id.', 401);
  }
  verifyClientSecretIfRequired(client, params.clientSecret);

  const codeHash = hashToken(params.code);
  const now = new Date();

  const authCode = await prisma.oAuthAuthorizationCode.findUnique({
    where: { codeHash },
  });
  if (!authCode || authCode.clientId !== client.clientId) {
    throw new OAuthProtocolError('invalid_grant', 'Authorization code is invalid.');
  }
  if (authCode.consumedAt !== null) {
    // Replay protection: revoke active tokens issued to this client/user pair on code replay.
    await prisma.oAuthToken.updateMany({
      where: { clientId: authCode.clientId, userId: authCode.userId, revokedAt: null },
      data: { revokedAt: now },
    });
    throw new OAuthProtocolError('invalid_grant', 'Authorization code has already been used.');
  }
  if (authCode.expiresAt.getTime() <= now.getTime()) {
    throw new OAuthProtocolError('invalid_grant', 'Authorization code has expired.');
  }
  if (authCode.redirectUri !== params.redirectUri) {
    throw new OAuthProtocolError('invalid_grant', 'redirect_uri does not match authorization request.');
  }
  if (!verifyPkceS256(params.codeVerifier, authCode.codeChallenge)) {
    throw new OAuthProtocolError('invalid_grant', 'PKCE code_verifier verification failed.');
  }

  const normalizedResource = params.resource
    ? normalizeResourceIndicator(params.resource, params.origin)
    : authCode.resource;
  if (params.resource && !normalizedResource) {
    throw new OAuthProtocolError('invalid_target', 'Requested resource indicator is not allowed.');
  }

  // Atomically consume the authorization code
  const consumed = await prisma.oAuthAuthorizationCode.updateMany({
    where: { id: authCode.id, consumedAt: null },
    data: { consumedAt: now },
  });
  if (consumed.count !== 1) {
    throw new OAuthProtocolError('invalid_grant', 'Authorization code has already been used.');
  }

  const access = generateOAuthSecret(OAUTH_ACCESS_TOKEN_PREFIX);
  const refresh = generateOAuthSecret(OAUTH_REFRESH_TOKEN_PREFIX);
  const accessExpiresAt = new Date(now.getTime() + OAUTH_ACCESS_TOKEN_TTL_SECONDS * 1000);
  const refreshExpiresAt = new Date(now.getTime() + OAUTH_REFRESH_TOKEN_TTL_SECONDS * 1000);

  await prisma.oAuthToken.create({
    data: {
      clientId: client.clientId,
      userId: authCode.userId,
      accessTokenHash: access.hash,
      accessTokenPrefix: access.prefix,
      refreshTokenHash: refresh.hash,
      scope: authCode.scope,
      resource: normalizedResource,
      accessExpiresAt,
      refreshExpiresAt,
    },
  });

  return {
    access_token: access.raw,
    token_type: 'Bearer',
    expires_in: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refresh.raw,
    scope: authCode.scope,
  };
}

export async function exchangeRefreshToken(params: {
  refreshToken: string;
  clientId?: string | null;
  clientSecret: string | null;
}) {
  const refreshHash = hashToken(params.refreshToken);
  const now = new Date();

  const existing = await prisma.oAuthToken.findUnique({
    where: { refreshTokenHash: refreshHash },
    include: { client: true },
  });
  if (!existing || existing.revokedAt !== null) {
    throw new OAuthProtocolError('invalid_grant', 'Refresh token is invalid or revoked.');
  }
  if (params.clientId && existing.clientId !== params.clientId) {
    throw new OAuthProtocolError('invalid_grant', 'Refresh token does not belong to this client.');
  }
  verifyClientSecretIfRequired(existing.client, params.clientSecret);

  if (existing.refreshExpiresAt && existing.refreshExpiresAt.getTime() <= now.getTime()) {
    throw new OAuthProtocolError('invalid_grant', 'Refresh token has expired.');
  }

  const access = generateOAuthSecret(OAUTH_ACCESS_TOKEN_PREFIX);
  const refresh = generateOAuthSecret(OAUTH_REFRESH_TOKEN_PREFIX);
  const accessExpiresAt = new Date(now.getTime() + OAUTH_ACCESS_TOKEN_TTL_SECONDS * 1000);
  const refreshExpiresAt = new Date(now.getTime() + OAUTH_REFRESH_TOKEN_TTL_SECONDS * 1000);

  const rotated = await prisma.oAuthToken.updateMany({
    where: {
      id: existing.id,
      refreshTokenHash: refreshHash,
      revokedAt: null,
    },
    data: {
      accessTokenHash: access.hash,
      accessTokenPrefix: access.prefix,
      refreshTokenHash: refresh.hash,
      accessExpiresAt,
      refreshExpiresAt,
      lastUsedAt: now,
    },
  });

  if (rotated.count !== 1) {
    throw new OAuthProtocolError('invalid_grant', 'Refresh token was already rotated or revoked.');
  }

  return {
    access_token: access.raw,
    token_type: 'Bearer',
    expires_in: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refresh.raw,
    scope: existing.scope,
  };
}

export async function revokeOAuthToken(rawToken: string): Promise<void> {
  if (!rawToken || rawToken.length > 512) return;
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  await prisma.oAuthToken.updateMany({
    where: {
      revokedAt: null,
      OR: [{ accessTokenHash: tokenHash }, { refreshTokenHash: tokenHash }],
    },
    data: { revokedAt: now },
  });
}

function extractRawBearer(request?: Request): string | null {
  const authHeader = request?.headers?.get('authorization');
  if (!authHeader || !authHeader.trim()) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  if (!match) return null;
  const token = match[1];
  if (!token || token.length > 512) return null;
  return token;
}

/**
 * Resolves a Remote MCP / REST Bearer token against BOTH:
 * 1. OAuth 2.1 access tokens (`pr_oat_...`) issued via `/oauth/authorize` -> `/api/oauth/token`
 * 2. Personal Access Tokens (`pr_pat_...`) issued via `/auth/cli` or `/settings/agents`
 */
export async function resolveRemoteMcpAuth(
  request?: Request,
  options?: { requiredScope?: string },
): Promise<ResolvedRemoteMcpAuth | null> {
  const rawToken = extractRawBearer(request);
  if (!rawToken) return null;

  if (rawToken.startsWith(OAUTH_ACCESS_TOKEN_PREFIX)) {
    const tokenHash = hashToken(rawToken);
    const record = await prisma.oAuthToken.findUnique({
      where: { accessTokenHash: tokenHash },
      include: {
        client: { select: { clientId: true, clientName: true } },
        user: { select: { id: true, email: true, name: true } },
      },
    });
    if (!record || !record.user || record.revokedAt !== null) return null;

    const now = new Date();
    if (record.accessExpiresAt.getTime() <= now.getTime()) return null;

    const scopes = record.scope.split(/\s+/).filter(Boolean);
    if (options?.requiredScope && !scopes.includes(options.requiredScope)) {
      return null;
    }

    const shouldTouch =
      record.lastUsedAt === null ||
      now.getTime() - record.lastUsedAt.getTime() >= LAST_USED_UPDATE_INTERVAL_MS;
    if (shouldTouch) {
      try {
        await prisma.oAuthToken.update({
          where: { id: record.id },
          data: { lastUsedAt: now },
        });
      } catch {
        // Best-effort telemetry only.
      }
    }

    return {
      userId: record.user.id,
      email: record.user.email,
      name: record.user.name,
      authMethod: 'oauth',
      tokenId: record.id,
      clientId: record.client.clientId,
      clientName: record.client.clientName,
      tokenPrefix: record.accessTokenPrefix,
      scopes,
    };
  }

  const pat = await resolveBearerPat(request, options);
  if (!pat) return null;

  return {
    userId: pat.userId,
    email: pat.email,
    name: pat.name,
    authMethod: 'pat',
    tokenId: pat.tokenId,
    clientName: pat.tokenName,
    tokenPrefix: pat.tokenPrefix,
    scopes: pat.scopes,
  };
}

export function oauthJsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...NO_STORE_HEADERS,
      ...OAUTH_CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

export function _resetOAuthRateLimitsForTests(): void {
  registerRateLimitBuckets.clear();
}
