// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

/**
 * Pure household / multi-player cardholder helpers shared across server
 * projections, client dashboards, Year-End Rescue, and statement reconciliation.
 * Kept free of database and auth imports so public and client surfaces can share it.
 */

export const ALL_PLAYERS_FILTER = 'ALL' as const;
export const UNASSIGNED_PLAYER_FILTER = 'UNASSIGNED' as const;
export const PRESET_PLAYER_LABELS = ['P1', 'P2'] as const;
export const MAX_PLAYER_LABEL_LENGTH = 32;

export interface CardWithPlayerIdentity {
  playerLabel?: string | null;
  nickname?: string | null;
}

export interface HouseholdPlayerOption {
  label: string;
  cardCount: number;
}

export interface HouseholdPlayerSummary {
  players: HouseholdPlayerOption[];
  unassignedCount: number;
  totalCount: number;
  hasAnyPlayerLabels: boolean;
  hasMultiplePlayers: boolean;
}

export interface HouseholdPlayerFilterOption {
  value: string;
  label: string;
  count: number;
}

const CANONICAL_PLAYER_RE = /^p(?:layer)?\s*([1-9])$/i;
const LEGACY_NICKNAME_PLAYER_RE = /(?:^|[\s\-:·(])(P[1-4])(?:$|[\s\-:·)])/i;

export function normalizePlayerLabel(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const collapsed = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_PLAYER_LABEL_LENGTH).trim();
  if (!collapsed) return null;

  const canonicalMatch = collapsed.match(CANONICAL_PLAYER_RE);
  if (canonicalMatch) {
    return `P${canonicalMatch[1]}`;
  }
  return collapsed;
}

/**
 * Resolves the effective player label for a card. Explicit `playerLabel` always
 * wins; when unset, legacy `P1`–`P4` tokens in `nickname` (such as from earlier
 * bulk-add owner prefixes) are recognized without mutating stored data.
 */
export function resolveCardPlayerLabel(
  card: CardWithPlayerIdentity | null | undefined
): string | null {
  if (!card) return null;
  const explicit = normalizePlayerLabel(card.playerLabel);
  if (explicit) return explicit;

  if (typeof card.nickname === 'string' && card.nickname.trim()) {
    const legacyMatch = card.nickname.match(LEGACY_NICKNAME_PLAYER_RE);
    if (legacyMatch) {
      return legacyMatch[1].toUpperCase();
    }
  }
  return null;
}

export function matchesPlayerFilter(
  card: CardWithPlayerIdentity | null | undefined,
  filter: string | null | undefined
): boolean {
  const trimmed = typeof filter === 'string' ? filter.trim() : '';
  if (!trimmed || trimmed.toUpperCase() === ALL_PLAYERS_FILTER) return true;
  const resolved = resolveCardPlayerLabel(card);
  if (trimmed.toUpperCase() === UNASSIGNED_PLAYER_FILTER) {
    return resolved === null;
  }
  const normalizedFilter = normalizePlayerLabel(trimmed);
  if (!normalizedFilter || !resolved) return false;
  return resolved.toLowerCase() === normalizedFilter.toLowerCase();
}

function comparePlayerLabels(left: string, right: string): number {
  const leftPreset = left.match(/^P([1-9])$/);
  const rightPreset = right.match(/^P([1-9])$/);
  if (leftPreset && rightPreset) {
    return Number(leftPreset[1]) - Number(rightPreset[1]);
  }
  if (leftPreset) return -1;
  if (rightPreset) return 1;
  return left.localeCompare(right, 'en', { sensitivity: 'base' });
}

export function summarizeHouseholdPlayers(
  cards: ReadonlyArray<CardWithPlayerIdentity>
): HouseholdPlayerSummary {
  const countsByKey = new Map<string, { label: string; cardCount: number }>();
  let unassignedCount = 0;

  for (const card of cards) {
    const label = resolveCardPlayerLabel(card);
    if (!label) {
      unassignedCount += 1;
      continue;
    }
    const key = label.toLowerCase();
    const existing = countsByKey.get(key);
    if (existing) {
      existing.cardCount += 1;
    } else {
      countsByKey.set(key, { label, cardCount: 1 });
    }
  }

  const players = Array.from(countsByKey.values()).sort((a, b) =>
    comparePlayerLabels(a.label, b.label)
  );

  const distinctBuckets = players.length + (unassignedCount > 0 && players.length > 0 ? 1 : 0);

  return {
    players,
    unassignedCount,
    totalCount: cards.length,
    hasAnyPlayerLabels: players.length > 0,
    hasMultiplePlayers: distinctBuckets >= 2,
  };
}

/**
 * Builds the canonical ordered list of household player filter options
 * (`All household`, `P1`/`P2` presets when active, alphabetical custom players,
 * and `Unassigned` when unlabeled cards coexist with labeled ones).
 */
export function buildHouseholdPlayerOptions(
  summary: HouseholdPlayerSummary
): HouseholdPlayerFilterOption[] {
  const options: HouseholdPlayerFilterOption[] = [
    { value: ALL_PLAYERS_FILTER, label: 'All household', count: summary.totalCount },
  ];

  if (!summary.hasAnyPlayerLabels) {
    return options;
  }

  const byKey = new Map(summary.players.map((p) => [p.label.toLowerCase(), p]));
  const hasP1OrP2 = summary.players.some((p) => p.label === 'P1' || p.label === 'P2');
  const seenKeys = new Set<string>();

  if (hasP1OrP2) {
    for (const preset of PRESET_PLAYER_LABELS) {
      const key = preset.toLowerCase();
      seenKeys.add(key);
      options.push({
        value: preset,
        label: preset,
        count: byKey.get(key)?.cardCount ?? 0,
      });
    }
  }

  for (const player of summary.players) {
    const key = player.label.toLowerCase();
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    options.push({
      value: player.label,
      label: player.label,
      count: player.cardCount,
    });
  }

  if (summary.unassignedCount > 0) {
    options.push({
      value: UNASSIGNED_PLAYER_FILTER,
      label: 'Unassigned',
      count: summary.unassignedCount,
    });
  }

  return options;
}
