// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import crypto from 'node:crypto';
import {
  _resetOAuthRateLimitsForTests,
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  buildWwwAuthenticateHeader,
  exchangeAuthorizationCode,
  exchangeRefreshToken,
  isAllowedOAuthRedirectUri,
  normalizeResourceIndicator,
  OAUTH_ACCESS_TOKEN_PREFIX,
  OAUTH_REFRESH_TOKEN_PREFIX,
  registerDynamicOAuthClient,
  resolveRemoteMcpAuth,
  revokeOAuthToken,
  verifyPkceS256,
} from '@/lib/oauth';
import { hashToken } from '@/lib/tokens';
import { prisma } from '@/lib/prisma';

jest.mock('@/lib/prisma', () => ({
  prisma: {
    oAuthClient: {
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    oAuthAuthorizationCode: {
      create: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    oAuthToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    personalAccessToken: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  },
}));

describe('OAuth 2.1 PKCE server and Remote MCP Bearer resolver', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    _resetOAuthRateLimitsForTests();
  });

  it('builds RFC 9728, RFC 8414, and WWW-Authenticate discovery metadata', () => {
    const origin = 'https://www.perks-reminder.com';
    const prm = buildProtectedResourceMetadata(origin);
    expect(prm.resource).toBe('https://www.perks-reminder.com/mcp');
    expect(prm.authorization_servers).toEqual([origin]);
    expect(prm.scopes_supported).toContain('mcp:tools');

    const asm = buildAuthorizationServerMetadata(origin);
    expect(asm.authorization_endpoint).toBe(`${origin}/oauth/authorize`);
    expect(asm.token_endpoint).toBe(`${origin}/api/oauth/token`);
    expect(asm.registration_endpoint).toBe(`${origin}/api/oauth/register`);
    expect(asm.code_challenge_methods_supported).toEqual(['S256']);

    const wwwAuth = buildWwwAuthenticateHeader(origin, { error: 'invalid_token' });
    expect(wwwAuth).toContain('resource_metadata="https://www.perks-reminder.com/.well-known/oauth-protected-resource"');
    expect(wwwAuth).toContain('error="invalid_token"');
  });

  it('validates OAuth redirect URIs, resource indicators, and PKCE S256 strictly', () => {
    expect(isAllowedOAuthRedirectUri('https://chatgpt.com/connector_platform_oauth_redirect')).toBe(true);
    expect(isAllowedOAuthRedirectUri('https://claude.ai/api/mcp/auth_callback')).toBe(true);
    expect(isAllowedOAuthRedirectUri('cursor://anysphere.cursor-retrieval/oauth/callback')).toBe(true);
    expect(isAllowedOAuthRedirectUri('chatgpt://oauth/callback')).toBe(true);
    expect(isAllowedOAuthRedirectUri('muse://oauth/callback')).toBe(true);
    expect(isAllowedOAuthRedirectUri('http://127.0.0.1:8765/callback')).toBe(true);
    expect(isAllowedOAuthRedirectUri('http://localhost:3333/cb')).toBe(true);
    expect(isAllowedOAuthRedirectUri('http://evil.example.com/cb')).toBe(false);
    expect(isAllowedOAuthRedirectUri('https://evil.example.com/cb#frag')).toBe(false);
    expect(isAllowedOAuthRedirectUri('javascript:alert(1)')).toBe(false);
    expect(isAllowedOAuthRedirectUri('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isAllowedOAuthRedirectUri('file:///etc/passwd')).toBe(false);

    expect(
      normalizeResourceIndicator('https://www.perks-reminder.com/mcp', 'https://www.perks-reminder.com'),
    ).toBe('https://www.perks-reminder.com/mcp');
    expect(
      normalizeResourceIndicator('https://evil.example.com/mcp', 'https://www.perks-reminder.com'),
    ).toBeNull();

    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    expect(verifyPkceS256(verifier, challenge)).toBe(true);
    expect(verifyPkceS256(`${verifier}x`, challenge)).toBe(false);
    expect(verifyPkceS256('too-short', challenge)).toBe(false);
  });

  it('registers dynamic public PKCE clients and rejects insecure redirect URIs', async () => {
    (prisma.oAuthClient.create as jest.Mock).mockImplementationOnce(async ({ data }) => ({
      ...data,
      id: 'oc_1',
      createdAt: new Date('2026-12-05T12:00:00Z'),
      updatedAt: new Date('2026-12-05T12:00:00Z'),
    }));

    const registered = await registerDynamicOAuthClient({
      client_name: 'ChatGPT Dots',
      redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
      token_endpoint_auth_method: 'none',
    });

    expect(registered.client_id).toMatch(/^pr_cli_/);
    expect(registered.client_name).toBe('ChatGPT Dots');
    expect(registered.token_endpoint_auth_method).toBe('none');
    expect('client_secret' in registered).toBe(false);

    await expect(
      registerDynamicOAuthClient({
        client_name: 'Bad Client',
        redirect_uris: ['http://untrusted.example.com/callback'],
      }),
    ).rejects.toThrow(/redirect_uri/i);
  });

  it('exchanges PKCE authorization code once, rotates refresh tokens, and revokes on replay', async () => {
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const rawCode = 'pr_ac_test_code_123456';

    (prisma.oAuthClient.findUnique as jest.Mock).mockResolvedValue({
      clientId: 'pr_cli_test',
      clientName: 'Meta Muse',
      tokenEndpointAuthMethod: 'none',
      clientSecretHash: null,
      redirectUris: ['https://muse.ai/oauth/callback'],
    });
    (prisma.oAuthAuthorizationCode.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'ac_1',
      codeHash: hashToken(rawCode),
      clientId: 'pr_cli_test',
      userId: 'usr_1',
      redirectUri: 'https://muse.ai/oauth/callback',
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
      scope: 'mcp:tools ledger:read ledger:write',
      resource: 'https://www.perks-reminder.com/mcp',
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
    });
    (prisma.oAuthAuthorizationCode.updateMany as jest.Mock).mockResolvedValueOnce({ count: 1 });
    (prisma.oAuthToken.create as jest.Mock).mockResolvedValueOnce({ id: 'tok_1' });

    const issued = await exchangeAuthorizationCode({
      code: rawCode,
      clientId: 'pr_cli_test',
      clientSecret: null,
      redirectUri: 'https://muse.ai/oauth/callback',
      codeVerifier: verifier,
      origin: 'https://www.perks-reminder.com',
    });

    expect(issued.access_token.startsWith(OAUTH_ACCESS_TOKEN_PREFIX)).toBe(true);
    expect(issued.refresh_token.startsWith(OAUTH_REFRESH_TOKEN_PREFIX)).toBe(true);
    expect(issued.token_type).toBe('Bearer');

    // Code replay triggers token revocation
    (prisma.oAuthAuthorizationCode.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'ac_1',
      codeHash: hashToken(rawCode),
      clientId: 'pr_cli_test',
      userId: 'usr_1',
      redirectUri: 'https://muse.ai/oauth/callback',
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
      scope: 'mcp:tools ledger:read ledger:write',
      resource: 'https://www.perks-reminder.com/mcp',
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: new Date(),
    });
    (prisma.oAuthToken.updateMany as jest.Mock).mockResolvedValueOnce({ count: 1 });

    await expect(
      exchangeAuthorizationCode({
        code: rawCode,
        clientId: 'pr_cli_test',
        clientSecret: null,
        redirectUri: 'https://muse.ai/oauth/callback',
        codeVerifier: verifier,
        origin: 'https://www.perks-reminder.com',
      }),
    ).rejects.toThrow(/already been used/i);
    expect(prisma.oAuthToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ clientId: 'pr_cli_test', userId: 'usr_1', revokedAt: null }),
      }),
    );

    // Refresh token rotation
    (prisma.oAuthToken.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'tok_1',
      clientId: 'pr_cli_test',
      userId: 'usr_1',
      refreshTokenHash: hashToken(issued.refresh_token),
      scope: 'mcp:tools ledger:read ledger:write',
      refreshExpiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      client: { tokenEndpointAuthMethod: 'none', clientSecretHash: null },
    });
    (prisma.oAuthToken.updateMany as jest.Mock).mockResolvedValueOnce({ count: 1 });

    const refreshed = await exchangeRefreshToken({
      refreshToken: issued.refresh_token,
      clientId: 'pr_cli_test',
      clientSecret: null,
    });
    expect(refreshed.access_token).not.toBe(issued.access_token);
    expect(refreshed.refresh_token).not.toBe(issued.refresh_token);

    // Revoke token
    (prisma.oAuthToken.updateMany as jest.Mock).mockResolvedValueOnce({ count: 1 });
    await revokeOAuthToken(refreshed.access_token);
    expect(prisma.oAuthToken.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ revokedAt: null }),
      }),
    );
  });

  it('resolves both OAuth 2.1 Bearer access tokens and Personal Access Tokens', async () => {
    const rawOAuth = `${OAUTH_ACCESS_TOKEN_PREFIX}sample_oauth_token_123456`;
    (prisma.oAuthToken.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'oat_1',
      userId: 'usr_1',
      accessTokenPrefix: rawOAuth.slice(0, 12),
      scope: 'mcp:tools ledger:read ledger:write',
      lastUsedAt: new Date(),
      accessExpiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      client: { clientId: 'pr_cli_gemini', clientName: 'Google Tasks in Gemini' },
      user: { id: 'usr_1', email: 'alex@example.com', name: 'Alex' },
    });

    const oauthReq = new Request('https://www.perks-reminder.com/mcp', {
      headers: { Authorization: `Bearer ${rawOAuth}` },
    });
    const oauthAuth = await resolveRemoteMcpAuth(oauthReq, { requiredScope: 'mcp:tools' });
    expect(oauthAuth).toMatchObject({
      userId: 'usr_1',
      authMethod: 'oauth',
      clientName: 'Google Tasks in Gemini',
    });

    const rawPat = 'pr_pat_sample_pat_token_123456';
    (prisma.personalAccessToken.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'pat_1',
      userId: 'usr_2',
      name: 'Meta Muse Custom Connector',
      tokenPrefix: rawPat.slice(0, 12),
      scopes: ['ledger:read', 'ledger:write'],
      lastUsedAt: new Date(),
      expiresAt: null,
      revokedAt: null,
      createdAt: new Date(),
      user: { id: 'usr_2', email: 'sam@example.com', name: 'Sam' },
    });

    const patReq = new Request('https://www.perks-reminder.com/mcp', {
      headers: { Authorization: `Bearer ${rawPat}` },
    });
    const patAuth = await resolveRemoteMcpAuth(patReq, { requiredScope: 'ledger:write' });
    expect(patAuth).toMatchObject({
      userId: 'usr_2',
      authMethod: 'pat',
      clientName: 'Meta Muse Custom Connector',
    });
  });
});
