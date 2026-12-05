// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_PLAYERS_FILTER,
  UNASSIGNED_PLAYER_FILTER,
  buildHouseholdPlayerOptions,
  matchesPlayerFilter,
  normalizePlayerLabel,
  resolveCardPlayerLabel,
  summarizeHouseholdPlayers,
} from '@perks-reminder/core';
import { generateCardDisplayNames } from '@perks-reminder/core';

describe('household-players helpers', () => {
  it('normalizes canonical P1/P2 variants and preserves custom player labels', () => {
    expect(normalizePlayerLabel('p1')).toBe('P1');
    expect(normalizePlayerLabel('  Player 2 ')).toBe('P2');
    expect(normalizePlayerLabel('player 3')).toBe('P3');
    expect(normalizePlayerLabel('  Alex   Chen  ')).toBe('Alex Chen');
    expect(normalizePlayerLabel('   ')).toBeNull();
    expect(normalizePlayerLabel(null)).toBeNull();
    expect(normalizePlayerLabel(undefined)).toBeNull();
  });

  it('resolves explicit playerLabel first and falls back to legacy P1-P4 nickname tokens', () => {
    expect(resolveCardPlayerLabel({ playerLabel: 'P2', nickname: 'Aspire P1' })).toBe('P2');
    expect(resolveCardPlayerLabel({ playerLabel: null, nickname: 'Aspire P2' })).toBe('P2');
    expect(resolveCardPlayerLabel({ playerLabel: null, nickname: 'P1 - Travel' })).toBe('P1');
    // Does not false-positive on words without token boundaries
    expect(resolveCardPlayerLabel({ playerLabel: null, nickname: 'Cap1 Venture' })).toBeNull();
    expect(resolveCardPlayerLabel({ playerLabel: null, nickname: 'Everyday Card' })).toBeNull();
    expect(resolveCardPlayerLabel(null)).toBeNull();
  });

  it('filters cards cleanly across ALL, P1, P2, custom labels, and UNASSIGNED', () => {
    const p1Card = { playerLabel: 'P1', nickname: null };
    const p2Card = { playerLabel: 'P2', nickname: null };
    const customCard = { playerLabel: 'Alex', nickname: null };
    const unlabeledCard = { playerLabel: null, nickname: 'Groceries' };

    expect(matchesPlayerFilter(p1Card, ALL_PLAYERS_FILTER)).toBe(true);
    expect(matchesPlayerFilter(p2Card, ALL_PLAYERS_FILTER)).toBe(true);
    expect(matchesPlayerFilter(null, ALL_PLAYERS_FILTER)).toBe(true);

    expect(matchesPlayerFilter(p1Card, 'P1')).toBe(true);
    expect(matchesPlayerFilter(p2Card, 'P1')).toBe(false);
    expect(matchesPlayerFilter(null, 'P1')).toBe(false);

    expect(matchesPlayerFilter(customCard, 'alex')).toBe(true);
    expect(matchesPlayerFilter(unlabeledCard, UNASSIGNED_PLAYER_FILTER)).toBe(true);
    expect(matchesPlayerFilter(p1Card, UNASSIGNED_PLAYER_FILTER)).toBe(false);
  });

  it('summarizes household players in P1 -> P2 -> alphabetical custom order', () => {
    const summary = summarizeHouseholdPlayers([
      { playerLabel: 'Sam' },
      { playerLabel: 'p2' },
      { playerLabel: 'P1' },
      { playerLabel: 'P2' },
      { playerLabel: null, nickname: 'Old Card' },
    ]);

    expect(summary).toEqual({
      players: [
        { label: 'P1', cardCount: 1 },
        { label: 'P2', cardCount: 2 },
        { label: 'Sam', cardCount: 1 },
      ],
      unassignedCount: 1,
      totalCount: 5,
      hasAnyPlayerLabels: true,
      hasMultiplePlayers: true,
    });

    expect(buildHouseholdPlayerOptions(summary)).toEqual([
      { value: 'ALL', label: 'All household', count: 5 },
      { value: 'P1', label: 'P1', count: 1 },
      { value: 'P2', label: 'P2', count: 2 },
      { value: 'Sam', label: 'Sam', count: 1 },
      { value: 'UNASSIGNED', label: 'Unassigned', count: 1 },
    ]);

    const unlabeledOnly = summarizeHouseholdPlayers([{ playerLabel: null }]);
    expect(buildHouseholdPlayerOptions(unlabeledOnly)).toEqual([
      { value: 'ALL', label: 'All household', count: 1 },
    ]);
  });

  it('disambiguates duplicate household cards in generateCardDisplayNames while keeping unlabeled behavior unchanged', () => {
    const labeled = generateCardDisplayNames([
      {
        id: 'plat-p1',
        name: 'American Express Platinum Card',
        issuer: 'American Express',
        lastFourDigits: '71005',
        playerLabel: 'P1',
      },
      {
        id: 'plat-p2',
        name: 'American Express Platinum Card',
        issuer: 'American Express',
        lastFourDigits: '82009',
        playerLabel: 'P2',
      },
    ]);

    expect(labeled[0].displayName).toBe('American Express Platinum Card (P1 · •••••71005)');
    expect(labeled[1].displayName).toBe('American Express Platinum Card (P2 · •••••82009)');

    const unlabeled = generateCardDisplayNames([
      {
        id: 'gold-1',
        name: 'American Express Gold Card',
        issuer: 'American Express',
        lastFourDigits: '11001',
      },
      {
        id: 'gold-2',
        name: 'American Express Gold Card',
        issuer: 'American Express',
        lastFourDigits: '22002',
      },
    ]);
    expect(unlabeled[0].displayName).toBe('American Express Gold Card (•••••11001)');
    expect(unlabeled[1].displayName).toBe('American Express Gold Card (•••••22002)');
  });
});

describe('household & statement reconciler migration SQL invariants', () => {
  const migrationFile = path.join(
    process.cwd(),
    'prisma/migrations/20261202000000_add_household_player_and_statement_reconciler/migration.sql'
  );
  const sql = fs.readFileSync(migrationFile, 'utf8');

  it('is strictly additive with nullable CreditCard.playerLabel and idempotent StatementCreditClaim key', () => {
    expect(sql).toContain('ALTER TABLE "CreditCard" ADD COLUMN "playerLabel" TEXT');
    expect(sql).toContain('CREATE TABLE "StatementCreditClaim"');
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "StatementCreditClaim_user_status_fingerprint_key" ON "StatementCreditClaim"("userId", "benefitStatusId", "lineFingerprint")'
    );
    expect(sql).not.toMatch(/DROP\s+(?:TABLE|COLUMN|TYPE|INDEX)\b/i);
    expect(sql).not.toMatch(/TRUNCATE\b/i);
    expect(sql).not.toMatch(/DELETE\s+FROM\b/i);
    expect(sql).not.toMatch(/UPDATE\s+"/i);
  });
});
