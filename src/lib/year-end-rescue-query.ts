// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { PRIMARY_SITE_URL } from './site';
import {
  DEFAULT_POSTING_BUFFER_DAYS,
  POSTING_BUFFER_OPTIONS,
  type RescueAnniversarySummary,
  type RescueCredit,
  type RescueWindow,
} from './year-end-rescue';

export type RescuePlayerFilter = 'ALL' | 'P1' | 'P2';
export type RescueWalletSlot = 'P1' | 'P2';

export interface ScopedRescueCredit extends RescueCredit {
  instanceKey: string;
  playerLabel: RescueWalletSlot | null;
}

export interface RescueQueryState {
  selected: readonly string[];
  p2Selected: readonly string[];
  playerFilter: RescuePlayerFilter;
  buffer: number;
  windowFilter: RescueWindow | 'all';
}

export interface ParsedRescueQuery {
  hasCardsParam: boolean;
  hasP2Param: boolean;
  hasBufferParam: boolean;
  selected: string[];
  p2Selected: string[];
  playerFilter: RescuePlayerFilter;
  buffer: number | null;
  windowFilter: RescueWindow | 'all';
}

export const RESCUE_WINDOW_ORDER: readonly RescueWindow[] = [
  'december',
  'q4',
  'h2',
  'calendar-year',
];

export const RESCUE_FOOTER_URL = 'www.perks-reminder.com/expiring';

const CARD_PREFIX = 'card:';

export function catalogKeyToSlug(catalogKey: string): string {
  return catalogKey.startsWith(CARD_PREFIX) ? catalogKey.slice(CARD_PREFIX.length) : catalogKey;
}

export function slugToCatalogKey(slug: string): string {
  const trimmed = slug.trim();
  return trimmed.startsWith(CARD_PREFIX) ? trimmed : `${CARD_PREFIX}${trimmed}`;
}

export function shortenCardName(cardName: string): string {
  return cardName
    .replace(/^American Express /, 'Amex ')
    .replace(/ World Elite Mastercard$/, '')
    .replace(/ American Express Card$/, ' Amex');
}

function dedupeKeys(keys: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const key of keys) {
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(key);
  }
  return result;
}

export function serializeRescueQueryParams(state: RescueQueryState): URLSearchParams {
  const params = new URLSearchParams();
  const p1 = dedupeKeys(state.selected);
  const p2 = dedupeKeys(state.p2Selected);

  if (p1.length > 0) params.set('cards', p1.map(catalogKeyToSlug).join(','));
  if (p2.length > 0) params.set('p2', p2.map(catalogKeyToSlug).join(','));
  if (p2.length > 0 && state.playerFilter !== 'ALL') {
    params.set('player', state.playerFilter);
  }
  if (state.buffer !== DEFAULT_POSTING_BUFFER_DAYS) {
    params.set('buffer', String(state.buffer));
  }
  if (state.windowFilter !== 'all') {
    params.set('window', state.windowFilter);
  }
  return params;
}

export function buildRescueShareUrl(
  state: RescueQueryState,
  origin: string = PRIMARY_SITE_URL
): string {
  const base = origin.replace(/\/+$/, '');
  const search = serializeRescueQueryParams(state).toString();
  return `${base}/expiring${search ? `?${search}` : ''}`;
}

export function parseRescueQueryParams(
  search: string | URLSearchParams,
  knownCardKeys: ReadonlySet<string>
): ParsedRescueQuery {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const rawCards = params.get('cards');
  const rawP2 = params.get('p2');

  const parseList = (raw: string | null) =>
    dedupeKeys(
      (raw ?? '')
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map(slugToCatalogKey)
        .filter((key) => knownCardKeys.has(key))
    );

  const selected = parseList(rawCards);
  const p2Selected = parseList(rawP2);

  const rawPlayer = params.get('player')?.toUpperCase();
  const playerFilter: RescuePlayerFilter =
    rawPlayer === 'P1' || rawPlayer === 'P2' ? rawPlayer : 'ALL';

  const rawBuffer = params.get('buffer');
  const parsedBuffer = rawBuffer ? Number(rawBuffer) : NaN;
  const validBuffer = POSTING_BUFFER_OPTIONS.find((option) => option === parsedBuffer) ?? null;

  const rawWindow = params.get('window') as RescueWindow | null;
  const windowFilter: RescueWindow | 'all' =
    rawWindow && RESCUE_WINDOW_ORDER.includes(rawWindow) ? rawWindow : 'all';

  return {
    hasCardsParam: rawCards !== null,
    hasP2Param: rawP2 !== null,
    hasBufferParam: validBuffer !== null,
    selected,
    p2Selected,
    playerFilter,
    buffer: validBuffer,
    windowFilter,
  };
}

export function scopeRescueCredits(
  credits: readonly RescueCredit[],
  options: {
    selected: readonly string[];
    p2Selected: readonly string[];
    hasHouseholdCards: boolean;
    playerFilter: RescuePlayerFilter;
  }
): ScopedRescueCredit[] {
  const { selected, p2Selected, hasHouseholdCards, playerFilter } = options;
  const anySelected = selected.length > 0 || p2Selected.length > 0;
  if (!anySelected) {
    return credits.map((credit) => ({
      ...credit,
      instanceKey: credit.key,
      playerLabel: null,
    }));
  }

  const p1Set = new Set(selected);
  if (!hasHouseholdCards) {
    return credits
      .filter((credit) => p1Set.has(credit.cardCatalogKey))
      .map((credit) => ({
        ...credit,
        instanceKey: credit.key,
        playerLabel: null,
      }));
  }

  const p2Set = new Set(p2Selected);
  const combined: ScopedRescueCredit[] = [];
  if (playerFilter === 'ALL' || playerFilter === 'P1') {
    for (const credit of credits) {
      if (p1Set.has(credit.cardCatalogKey)) {
        combined.push({
          ...credit,
          instanceKey: `P1:${credit.key}`,
          playerLabel: 'P1',
        });
      }
    }
  }
  if (playerFilter === 'ALL' || playerFilter === 'P2') {
    for (const credit of credits) {
      if (p2Set.has(credit.cardCatalogKey)) {
        combined.push({
          ...credit,
          instanceKey: `P2:${credit.key}`,
          playerLabel: 'P2',
        });
      }
    }
  }
  combined.sort(
    (left, right) =>
      right.amount - left.amount ||
      left.cardName.localeCompare(right.cardName) ||
      (left.playerLabel ?? '').localeCompare(right.playerLabel ?? '')
  );
  return combined;
}

export const RESCUE_STORAGE_KEY = 'perks-reminder:year-end-rescue';

export interface HydratedRescueState {
  now: Date;
  selected: string[];
  p2Selected: string[];
  householdOpen: boolean;
  editingWallet: RescueWalletSlot;
  playerFilter: RescuePlayerFilter;
  buffer: number;
  windowFilter: RescueWindow | 'all';
  shouldPersistStorage: boolean;
}

function sameKeyList(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  const rightSet = new Set(right);
  return left.every((key) => rightSet.has(key));
}

export function readInitialRescueState(
  knownCardKeys: ReadonlySet<string>,
  hydrated: boolean,
  nowIso: string
): HydratedRescueState {
  if (!hydrated) {
    return {
      now: new Date(nowIso),
      selected: [],
      p2Selected: [],
      householdOpen: false,
      editingWallet: 'P1',
      playerFilter: 'ALL',
      buffer: DEFAULT_POSTING_BUFFER_DAYS,
      windowFilter: 'all',
      shouldPersistStorage: false,
    };
  }

  const parsedUrl = parseRescueQueryParams(window.location.search, knownCardKeys);
  let fromStorage: { cards?: string[]; p2?: string[]; buffer?: number } = {};
  try {
    fromStorage = JSON.parse(window.localStorage.getItem(RESCUE_STORAGE_KEY) ?? '{}');
  } catch {
    fromStorage = {};
  }

  const storedP1 = Array.isArray(fromStorage.cards)
    ? fromStorage.cards.filter((key) => knownCardKeys.has(key))
    : [];
  const storedP2 = Array.isArray(fromStorage.p2)
    ? fromStorage.p2.filter((key) => knownCardKeys.has(key))
    : [];

  const hasUrlWallet = parsedUrl.hasCardsParam || parsedUrl.hasP2Param;
  const selected = hasUrlWallet ? parsedUrl.selected : storedP1;
  const p2Selected = hasUrlWallet ? parsedUrl.p2Selected : storedP2;

  const urlMatchesStoredWallet =
    (storedP1.length > 0 || storedP2.length > 0) &&
    sameKeyList(selected, storedP1) &&
    sameKeyList(p2Selected, storedP2);

  const storedBuffer = POSTING_BUFFER_OPTIONS.find((option) => option === fromStorage.buffer);

  return {
    now: new Date(),
    selected,
    p2Selected,
    householdOpen: p2Selected.length > 0 || parsedUrl.playerFilter !== 'ALL',
    editingWallet: selected.length === 0 && p2Selected.length > 0 ? 'P2' : 'P1',
    playerFilter: parsedUrl.playerFilter,
    buffer: parsedUrl.buffer ?? storedBuffer ?? DEFAULT_POSTING_BUFFER_DAYS,
    windowFilter: parsedUrl.windowFilter,
    shouldPersistStorage: !hasUrlWallet || urlMatchesStoredWallet,
  };
}

export function computeRescueAnniversaryCount(
  anniversaryCredits: readonly RescueAnniversarySummary[],
  options: {
    selected: readonly string[];
    p2Selected: readonly string[];
    hasHouseholdCards: boolean;
    playerFilter: RescuePlayerFilter;
  }
): number {
  const { selected, p2Selected, hasHouseholdCards, playerFilter } = options;
  const p1Set = new Set(selected);
  const p2Set = new Set(p2Selected);
  let sum = 0;
  if (!hasHouseholdCards || playerFilter === 'ALL' || playerFilter === 'P1') {
    sum += anniversaryCredits
      .filter((entry) => p1Set.has(entry.cardCatalogKey))
      .reduce((acc, entry) => acc + entry.count, 0);
  }
  if (hasHouseholdCards && (playerFilter === 'ALL' || playerFilter === 'P2')) {
    sum += anniversaryCredits
      .filter((entry) => p2Set.has(entry.cardCatalogKey))
      .reduce((acc, entry) => acc + entry.count, 0);
  }
  return sum;
}
