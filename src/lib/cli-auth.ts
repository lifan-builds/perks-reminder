// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import crypto from 'crypto';
import { getServerSession } from 'next-auth/next';
import { authOptions } from './auth';
import { prisma } from './prisma';
import { hashToken } from './tokens';
import { getCanonicalAuthUrl, PRIMARY_SITE_URL } from './site';

export const PAT_PREFIX = 'pr_pat_';
export const PAT_DISPLAY_PREFIX_LENGTH = 12;
export const DEFAULT_PAT_SCOPES = ['ledger:read', 'ledger:write'] as const;
export const CLI_AUTH_TTL_SECONDS = 600;
export const CLI_AUTH_POLL_INTERVAL_SECONDS = 2;
export const CLI_AUTH_DEFAULT_CLIENT_NAME = 'Perks Reminder CLI';

export const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

const USER_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const HKDF_INFO = 'perks-reminder:cli-auth-pending-token:v1';
const ENCRYPTION_VERSION = 'v1';
const LAST_USED_UPDATE_INTERVAL_MS = 60_000;

const START_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const START_RATE_LIMIT_MAX_REQUESTS = 20;
const START_RATE_LIMIT_MAX_KEYS = 2_000;

const startRateLimitBuckets = new Map<string, number[]>();

export interface GeneratedPersonalAccessToken {
  token: string;
  tokenPrefix: string;
  tokenHash: string;
}

export interface GeneratedDeviceCode {
  deviceCode: string;
  deviceCodeHash: string;
}

export interface ResolvedPatUser {
  userId: string;
  email: string;
  name: string | null;
  authMethod: 'pat';
  tokenId: string;
  tokenName: string;
  tokenPrefix: string;
  scopes: string[];
  tokenCreatedAt: Date;
}

export interface ResolvedSessionUser {
  userId: string;
  email: string | null;
  name: string | null;
  authMethod: 'session';
  tokenId?: undefined;
}

export type ResolvedRequestUser = ResolvedPatUser | ResolvedSessionUser;

export function generatePersonalAccessToken(): GeneratedPersonalAccessToken {
  const token = `${PAT_PREFIX}${crypto.randomBytes(32).toString('base64url')}`;
  return {
    token,
    tokenPrefix: token.slice(0, PAT_DISPLAY_PREFIX_LENGTH),
    tokenHash: hashToken(token),
  };
}

export function generateDeviceCode(): GeneratedDeviceCode {
  const deviceCode = crypto.randomBytes(32).toString('base64url');
  return {
    deviceCode,
    deviceCodeHash: hashToken(deviceCode),
  };
}

export function generateUserCode(): string {
  let raw = '';
  for (let i = 0; i < 8; i += 1) {
    raw += USER_CODE_ALPHABET[crypto.randomInt(0, USER_CODE_ALPHABET.length)];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function normalizeUserCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const compact = raw.replace(/[\s-]+/g, '').toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(compact)) return null;
  return `${compact.slice(0, 4)}-${compact.slice(4)}`;
}

export function sanitizeClientName(raw: unknown): string {
  if (typeof raw !== 'string') return CLI_AUTH_DEFAULT_CLIENT_NAME;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || CLI_AUTH_DEFAULT_CLIENT_NAME;
}

function derivePendingTokenKey(): Buffer {
  const secret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error('CLI auth pending-token encryption requires NEXTAUTH_SECRET');
  }
  const derived = crypto.hkdfSync(
    'sha256',
    Buffer.from(secret, 'utf8'),
    Buffer.alloc(0),
    Buffer.from(HKDF_INFO, 'utf8'),
    32,
  );
  return Buffer.from(derived);
}

export function encryptPendingToken(rawToken: string): string {
  const key = derivePendingTokenKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(rawToken, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${ENCRYPTION_VERSION}:${iv.toString('base64url')}:${authTag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptPendingToken(encrypted: string): string {
  const parts = encrypted.split(':');
  if (parts.length !== 4 || parts[0] !== ENCRYPTION_VERSION) {
    throw new Error('Unsupported encrypted pending token format');
  }
  const [, ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64url');
  const authTag = Buffer.from(tagB64, 'base64url');
  const ciphertext = Buffer.from(dataB64, 'base64url');

  if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
    throw new Error('Malformed encrypted pending token payload');
  }

  const key = derivePendingTokenKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}

export function resolveCliVerificationOrigin(request?: Request): string {
  const configured = getCanonicalAuthUrl(process.env.NEXTAUTH_URL);
  if (configured) return configured;

  if (request?.url) {
    try {
      return new URL(request.url).origin;
    } catch {
      // fall through to primary site URL
    }
  }

  return PRIMARY_SITE_URL.replace(/\/$/, '');
}

export function extractBearerToken(request?: Request): {
  present: boolean;
  token: string | null;
} {
  const authHeader = request?.headers?.get('authorization');
  if (!authHeader || !authHeader.trim()) {
    return { present: false, token: null };
  }

  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  if (!match) {
    return { present: true, token: null };
  }

  const token = match[1];
  if (!token.startsWith(PAT_PREFIX) || token.length <= PAT_PREFIX.length || token.length > 256) {
    return { present: true, token: null };
  }

  return { present: true, token };
}

export async function resolveBearerPat(
  request?: Request,
  options?: { requiredScope?: string },
): Promise<ResolvedPatUser | null> {
  const { token } = extractBearerToken(request);
  if (!token) return null;

  const tokenHash = hashToken(token);
  const record = await prisma.personalAccessToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      name: true,
      tokenPrefix: true,
      scopes: true,
      lastUsedAt: true,
      expiresAt: true,
      revokedAt: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
        },
      },
    },
  });

  if (!record || !record.user) return null;
  if (record.revokedAt !== null) return null;

  const now = new Date();
  if (record.expiresAt !== null && record.expiresAt.getTime() <= now.getTime()) {
    return null;
  }

  if (options?.requiredScope && !record.scopes.includes(options.requiredScope)) {
    return null;
  }

  const shouldTouchLastUsed =
    record.lastUsedAt === null ||
    now.getTime() - record.lastUsedAt.getTime() >= LAST_USED_UPDATE_INTERVAL_MS;

  if (shouldTouchLastUsed) {
    try {
      await prisma.personalAccessToken.update({
        where: { id: record.id },
        data: { lastUsedAt: now },
      });
    } catch {
      // Best-effort lastUsedAt tracking should never fail an authorized request.
    }
  }

  return {
    userId: record.user.id,
    email: record.user.email,
    name: record.user.name,
    authMethod: 'pat',
    tokenId: record.id,
    tokenName: record.name,
    tokenPrefix: record.tokenPrefix,
    scopes: record.scopes,
    tokenCreatedAt: record.createdAt,
  };
}

export async function resolveRequestUser(
  request?: Request,
  options?: { requiredScope?: string },
): Promise<ResolvedRequestUser | null> {
  const bearer = extractBearerToken(request);
  if (bearer.present) {
    if (!bearer.token) return null;
    return resolveBearerPat(request, options);
  }

  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return null;
  }

  return {
    userId: session.user.id,
    email: session.user.email ?? null,
    name: session.user.name ?? null,
    authMethod: 'session',
  };
}

function extractClientIp(request?: Request): string {
  const forwarded = request?.headers?.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request?.headers?.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

export function checkCliStartRateLimit(
  request?: Request,
  nowMs = Date.now(),
): { allowed: boolean; retryAfterSeconds?: number } {
  const key = extractClientIp(request);
  const cutoff = nowMs - START_RATE_LIMIT_WINDOW_MS;

  if (startRateLimitBuckets.size >= START_RATE_LIMIT_MAX_KEYS && !startRateLimitBuckets.has(key)) {
    for (const [existingKey, timestamps] of startRateLimitBuckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        startRateLimitBuckets.delete(existingKey);
      } else {
        startRateLimitBuckets.set(existingKey, fresh);
      }
    }
    if (startRateLimitBuckets.size >= START_RATE_LIMIT_MAX_KEYS) {
      const oldestKey = startRateLimitBuckets.keys().next().value;
      if (oldestKey !== undefined) {
        startRateLimitBuckets.delete(oldestKey);
      }
    }
  }

  const recent = (startRateLimitBuckets.get(key) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= START_RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterMs = Math.max(1_000, recent[0] + START_RATE_LIMIT_WINDOW_MS - nowMs);
    startRateLimitBuckets.set(key, recent);
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  recent.push(nowMs);
  startRateLimitBuckets.set(key, recent);
  return { allowed: true };
}

export function _resetCliAuthRateLimitsForTests(): void {
  startRateLimitBuckets.clear();
}
