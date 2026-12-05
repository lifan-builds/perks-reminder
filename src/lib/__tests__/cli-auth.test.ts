/** @jest-environment node */
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import fs from 'node:fs';
import path from 'node:path';
import {
  CLI_AUTH_DEFAULT_CLIENT_NAME,
  decryptPendingToken,
  encryptPendingToken,
  generatePersonalAccessToken,
  generateUserCode,
  normalizeUserCode,
  PAT_DISPLAY_PREFIX_LENGTH,
  PAT_PREFIX,
  resolveCliVerificationOrigin,
  sanitizeClientName,
} from '../cli-auth';
import { hashToken } from '../tokens';

describe('cli-auth helpers and additive migration invariants', () => {
  const originalSecret = process.env.NEXTAUTH_SECRET;
  const originalAuthSecret = process.env.AUTH_SECRET;
  const originalNextAuthUrl = process.env.NEXTAUTH_URL;

  beforeEach(() => {
    process.env.NEXTAUTH_SECRET = 'unit-test-secret-for-aes-gcm-256';
    delete process.env.AUTH_SECRET;
    process.env.NEXTAUTH_URL = 'https://perks-reminder.com';
  });

  afterAll(() => {
    process.env.NEXTAUTH_SECRET = originalSecret;
    process.env.AUTH_SECRET = originalAuthSecret;
    process.env.NEXTAUTH_URL = originalNextAuthUrl;
  });

  it('generates prefixed PATs with matching display prefix and sha256 hash', () => {
    const generated = generatePersonalAccessToken();
    expect(generated.token.startsWith(PAT_PREFIX)).toBe(true);
    expect(generated.token.length).toBeGreaterThan(40);
    expect(generated.tokenPrefix).toBe(generated.token.slice(0, PAT_DISPLAY_PREFIX_LENGTH));
    expect(generated.tokenHash).toBe(hashToken(generated.token));
    expect(generated.tokenHash).not.toBe(generated.token);
  });

  it('encrypts and decrypts pending PATs with AES-256-GCM and rejects tampering', () => {
    const raw = generatePersonalAccessToken().token;
    const cipherA = encryptPendingToken(raw);
    const cipherB = encryptPendingToken(raw);

    expect(cipherA).not.toBe(cipherB); // unique random IV every call
    expect(cipherA).not.toContain(raw);
    expect(decryptPendingToken(cipherA)).toBe(raw);
    expect(decryptPendingToken(cipherB)).toBe(raw);

    // Tamper with ciphertext
    const parts = cipherA.split(':');
    parts[3] = `${parts[3].slice(0, -2)}AA`;
    expect(() => decryptPendingToken(parts.join(':'))).toThrow();

    // Missing secret refuses encryption
    delete process.env.NEXTAUTH_SECRET;
    expect(() => encryptPendingToken(raw)).toThrow('NEXTAUTH_SECRET');
  });

  it('generates and normalizes user codes without ambiguous characters', () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateUserCode();
      expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
      expect(normalizeUserCode(code.toLowerCase().replace('-', ' '))).toBe(code);
    }
    expect(normalizeUserCode('abc-123')).toBeNull();
    expect(normalizeUserCode('ABCD-EFG!')).toBeNull();
    expect(normalizeUserCode(null)).toBeNull();
  });

  it('sanitizes client names and canonicalizes verification origin against Host header spoofing', () => {
    expect(sanitizeClientName('  Codex\u0000\nCLI  ')).toBe('Codex CLI');
    expect(sanitizeClientName('')).toBe(CLI_AUTH_DEFAULT_CLIENT_NAME);
    expect(sanitizeClientName('x'.repeat(120)).length).toBe(80);

    const spoofedReq = new Request('https://evil.example.com/api/auth/cli/start');
    expect(resolveCliVerificationOrigin(spoofedReq)).toBe('https://www.perks-reminder.com');
  });

  it('keeps the CLI auth + PAT Prisma migration strictly additive expand-only', () => {
    const migrationPath = path.join(
      process.cwd(),
      'prisma/migrations/20261205000000_add_cli_auth_and_pat/migration.sql',
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');

    expect(sql).toContain('CREATE TYPE "CliAuthStatus"');
    expect(sql).toContain('CREATE TABLE "PersonalAccessToken"');
    expect(sql).toContain('CREATE TABLE "CliAuthSession"');
    expect(sql).not.toMatch(/DROP\s+(?:TABLE|COLUMN|TYPE|INDEX)\b/i);
    expect(sql).not.toMatch(/TRUNCATE\b/i);
    expect(sql).not.toMatch(/DELETE\s+FROM\b/i);
    expect(sql).not.toMatch(/UPDATE\s+"/i);
    // Only the two new tables may be altered (for their own FK constraints)
    const alterMatches = Array.from(sql.matchAll(/ALTER\s+TABLE\s+"([^"]+)"/gi)).map((m) => m[1]);
    expect(alterMatches.every((t) => t === 'PersonalAccessToken' || t === 'CliAuthSession')).toBe(
      true,
    );
  });
});
