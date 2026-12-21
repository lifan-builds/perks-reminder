// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { benefitTrackingKey } from '../cycles/benefit-tracking-modes.js';
import { toCents } from '../cycles/benefit-status-transitions.js';
import { normalizePlayerLabel } from '../cycles/household-players.js';
import { BenefitTrackingMode, CardLifecycleStatus } from '../types/index.js';
import type {
  BenefitStatusRecord,
  CardRecord,
  CustomBenefitRecord,
  LedgerDocumentV2,
  StatementClaimRecord,
  TrackingPreferenceRecord,
} from './ledger-schema.js';
import type { TrackingTarget } from './types.js';

export function statusNaturalKey(row: {
  creditCardId: string | null;
  benefitCatalogKey: string | null;
  customBenefitId: string | null;
  cycleStartDate: string;
  occurrenceIndex: number;
}): string {
  const startDay = row.cycleStartDate.slice(0, 10);
  if (row.benefitCatalogKey) {
    return `std|${row.creditCardId ?? ''}|${row.benefitCatalogKey}|${startDay}|${row.occurrenceIndex}`;
  }
  return `cus|${row.customBenefitId ?? ''}|${startDay}|${row.occurrenceIndex}`;
}

export function trackingNaturalKey(target: TrackingTarget): string {
  const sharedKey = benefitTrackingKey({
    creditCardId: target.creditCardId,
    benefitCatalogKey: target.benefitCatalogKey,
    customBenefitId: target.customBenefitId,
  });
  if (sharedKey) return sharedKey;
  return target.benefitCatalogKey
    ? `standard-catalog:${target.creditCardId ?? ''}:${target.benefitCatalogKey}`
    : `custom:${target.customBenefitId ?? ''}`;
}

export interface MergeLedgerDocumentsResult {
  document: LedgerDocumentV2;
  idMap: {
    cards: Record<string, string>;
    customBenefits: Record<string, string>;
    benefitStatuses: Record<string, string>;
  };
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function normalizeOptionalString(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function cardSortKey(card: CardRecord): string {
  return [
    card.openedDate ?? '9999-99-99',
    card.createdAt ?? '9999-99-99T00:00:00.000Z',
    card.lastFourDigits ?? '',
    card.nickname ?? '',
    card.id,
  ].join('|');
}

function compareTimestamp(a: string | undefined | null, b: string | undefined | null): number {
  const ta = a ? Date.parse(a) : Number.NaN;
  const tb = b ? Date.parse(b) : Number.NaN;
  if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
  if (Number.isNaN(tb)) return 1;
  if (Number.isNaN(ta)) return -1;
  return ta - tb;
}

function isStatusUntouched(status: BenefitStatusRecord): boolean {
  return (
    !status.isCompleted &&
    !status.isNotUsable &&
    toCents(status.usedAmount) === 0 &&
    status.claimSource === null
  );
}

function pickCardMatch(
  incoming: CardRecord,
  unmatchedBaseCards: CardRecord[]
): CardRecord | null {
  if (incoming.syncKey) {
    const bySync = unmatchedBaseCards.find((c) => c.syncKey && c.syncKey === incoming.syncKey);
    if (bySync) return bySync;
  }

  const byId = unmatchedBaseCards.find((c) => c.id === incoming.id);
  if (byId) return byId;

  const incPlayer = normalizePlayerLabel(incoming.playerLabel);
  const sameCatalogAndPlayer = unmatchedBaseCards.filter(
    (c) =>
      c.cardCatalogKey === incoming.cardCatalogKey &&
      normalizePlayerLabel(c.playerLabel) === incPlayer
  );
  if (sameCatalogAndPlayer.length === 0) {
    return null;
  }

  if (incoming.lastFourDigits) {
    const byDigits = sameCatalogAndPlayer.find(
      (c) => c.lastFourDigits === incoming.lastFourDigits
    );
    if (byDigits) return byDigits;
  }

  const incNick = normalizeOptionalString(incoming.nickname);
  if (incNick) {
    const byNick = sameCatalogAndPlayer.find(
      (c) =>
        normalizeOptionalString(c.nickname) === incNick &&
        (!incoming.lastFourDigits || !c.lastFourDigits || c.lastFourDigits === incoming.lastFourDigits)
    );
    if (byNick) return byNick;
  }

  // Ordered positional matching for compatible undated/unlabeled copies (fixes `plat x2` & CUID round-trip).
  const compatible = sameCatalogAndPlayer
    .filter((c) => {
      if (incoming.lastFourDigits && c.lastFourDigits && c.lastFourDigits !== incoming.lastFourDigits) {
        return false;
      }
      if (incNick && c.nickname && normalizeOptionalString(c.nickname) !== incNick) {
        return false;
      }
      if (incoming.openedDate && c.openedDate && c.openedDate !== incoming.openedDate) {
        return false;
      }
      return true;
    })
    .sort((a, b) => cardSortKey(a).localeCompare(cardSortKey(b)));

  return compatible[0] ?? null;
}

function coalesceNullable<T>(
  baseVal: T | null,
  incomingVal: T | null,
  preferIncomingTimestamped: boolean
): T | null {
  if (preferIncomingTimestamped) {
    return incomingVal !== null ? incomingVal : baseVal;
  }
  return baseVal !== null ? baseVal : incomingVal;
}

function mergeCardRecords(base: CardRecord, incoming: CardRecord): CardRecord {
  const bothStamped = Boolean(base.updatedAt && incoming.updatedAt);
  const cmp = compareTimestamp(incoming.updatedAt, base.updatedAt);
  const incomingIsNewer = bothStamped ? cmp > 0 : false;

  const mergedEvents = new Map<string, CardRecord['events'][number]>();
  for (const evt of [...base.events, ...incoming.events]) {
    const dedupeKey = `${evt.eventType}|${evt.eventDate}|${evt.description.trim()}`;
    if (!mergedEvents.has(dedupeKey)) {
      mergedEvents.set(dedupeKey, clone(evt));
    }
  }

  let lifecycleStatus = base.lifecycleStatus;
  if (incomingIsNewer) {
    lifecycleStatus = incoming.lifecycleStatus;
  } else if (
    base.lifecycleStatus === CardLifecycleStatus.ACTIVE &&
    incoming.lifecycleStatus !== CardLifecycleStatus.ACTIVE
  ) {
    lifecycleStatus = incoming.lifecycleStatus;
  }

  const maxUpdatedAt =
    compareTimestamp(incoming.updatedAt, base.updatedAt) > 0
      ? incoming.updatedAt
      : base.updatedAt ?? incoming.updatedAt;

  return {
    id: base.id,
    ...(base.syncKey ?? incoming.syncKey ? { syncKey: base.syncKey ?? incoming.syncKey } : {}),
    cardCatalogKey: base.cardCatalogKey,
    name: incomingIsNewer ? incoming.name : base.name,
    issuer: incomingIsNewer ? incoming.issuer : base.issuer,
    nickname:
      bothStamped && incomingIsNewer
        ? incoming.nickname
        : coalesceNullable(base.nickname, incoming.nickname, false),
    playerLabel:
      bothStamped && incomingIsNewer
        ? incoming.playerLabel
        : coalesceNullable(base.playerLabel, incoming.playerLabel, false),
    lastFourDigits: coalesceNullable(base.lastFourDigits, incoming.lastFourDigits, incomingIsNewer),
    openedDate: coalesceNullable(base.openedDate, incoming.openedDate, incomingIsNewer),
    biltFirstAnniversary: coalesceNullable(base.biltFirstAnniversary ?? null, incoming.biltFirstAnniversary ?? null, incomingIsNewer),
    biltLegacyElection: coalesceNullable(base.biltLegacyElection ?? null, incoming.biltLegacyElection ?? null, incomingIsNewer),
    lifecycleStatus,
    closedDate:
      lifecycleStatus === CardLifecycleStatus.ACTIVE
        ? null
        : coalesceNullable(base.closedDate, incoming.closedDate, incomingIsNewer),
    annualFeeAmount:
      bothStamped && incomingIsNewer
        ? incoming.annualFeeAmount
        : coalesceNullable(base.annualFeeAmount, incoming.annualFeeAmount, false),
    annualFeeDueDate: coalesceNullable(
      base.annualFeeDueDate,
      incoming.annualFeeDueDate,
      incomingIsNewer
    ),
    signupBonusDeadline: coalesceNullable(
      base.signupBonusDeadline,
      incoming.signupBonusDeadline,
      incomingIsNewer
    ),
    spendDeadline: coalesceNullable(base.spendDeadline, incoming.spendDeadline, incomingIsNewer),
    productChangedFrom: coalesceNullable(
      base.productChangedFrom,
      incoming.productChangedFrom,
      incomingIsNewer
    ),
    productChangedTo: coalesceNullable(
      base.productChangedTo,
      incoming.productChangedTo,
      incomingIsNewer
    ),
    lifecycleNotes:
      bothStamped && incomingIsNewer
        ? incoming.lifecycleNotes
        : coalesceNullable(base.lifecycleNotes, incoming.lifecycleNotes, false),
    ...(base.createdAt ?? incoming.createdAt
      ? { createdAt: base.createdAt ?? incoming.createdAt }
      : {}),
    ...(maxUpdatedAt ? { updatedAt: maxUpdatedAt } : {}),
    events: Array.from(mergedEvents.values()),
  };
}

function mergeBenefitStatusRecords(
  base: BenefitStatusRecord,
  incoming: BenefitStatusRecord
): { winner: BenefitStatusRecord; preferIncoming: boolean } {
  const baseUntouched = isStatusUntouched(base);
  const incUntouched = isStatusUntouched(incoming);
  const syncKey = base.syncKey ?? incoming.syncKey;

  const choose = (
    chosen: BenefitStatusRecord,
    preferIncoming: boolean
  ): { winner: BenefitStatusRecord; preferIncoming: boolean } => ({
    winner: {
      ...clone(chosen),
      id: base.id,
      creditCardId: base.creditCardId ?? chosen.creditCardId,
      customBenefitId: base.customBenefitId ?? chosen.customBenefitId,
      ...(syncKey ? { syncKey } : {}),
    },
    preferIncoming,
  });

  // Never let an untouched $0 row clobber a claimed row unless incoming explicitly has a newer timestamp after reset.
  if (!baseUntouched && incUntouched) {
    if (
      base.updatedAt &&
      incoming.updatedAt &&
      compareTimestamp(incoming.updatedAt, base.updatedAt) > 0
    ) {
      return choose(incoming, true);
    }
    return choose(base, false);
  }
  if (baseUntouched && !incUntouched) {
    return choose(incoming, true);
  }
  if (baseUntouched && incUntouched) {
    return choose(base, false);
  }

  // Both sides have claims or overrides.
  if (base.updatedAt && incoming.updatedAt) {
    const cmp = compareTimestamp(incoming.updatedAt, base.updatedAt);
    if (cmp !== 0) {
      return cmp > 0 ? choose(incoming, true) : choose(base, false);
    }
  }

  // USER overrides beat AUTO claims when timestamps are unavailable or tied.
  if (base.claimSource === 'USER' && incoming.claimSource === 'AUTO') {
    return choose(base, false);
  }
  if (base.claimSource === 'AUTO' && incoming.claimSource === 'USER') {
    return choose(incoming, true);
  }

  if (incoming.isCompleted !== base.isCompleted) {
    return incoming.isCompleted ? choose(incoming, true) : choose(base, false);
  }
  if (toCents(incoming.usedAmount) !== toCents(base.usedAmount)) {
    return toCents(incoming.usedAmount) > toCents(base.usedAmount)
      ? choose(incoming, true)
      : choose(base, false);
  }
  const cmpCompleted = compareTimestamp(incoming.completedAt, base.completedAt);
  if (cmpCompleted > 0) {
    return choose(incoming, true);
  }
  return choose(base, false);
}

/**
 * Shared deterministic, progress-preserving LedgerDocumentV2 merge engine used by
 * both Local (`InMemoryLedgerRepository`) and Web (`importUserLedgerV2`).
 *
 * - Matches cards by `syncKey -> exact id -> lastFourDigits / nickname / ordered compatible copy`
 * - Matches custom benefits by `syncKey -> exact id -> natural key`
 * - Never clobbers claimed BenefitStatus rows with untouched `$0` rows
 * - Remaps `statementClaims.benefitStatusId` when merged statuses retain local IDs
 * - Prunes orphaned `statementClaims` for any status that ends untouched (`$0 && !isCompleted`)
 */
export function mergeLedgerDocumentsV2(
  base: LedgerDocumentV2,
  incoming: LedgerDocumentV2,
  options?: { now?: Date }
): MergeLedgerDocumentsResult {
  const now = options?.now ?? new Date();
  const cardIdMap: Record<string, string> = {};
  const customIdMap: Record<string, string> = {};
  const statusIdMap: Record<string, string> = {};

  const mergedCards: CardRecord[] = base.cards.map((c) => clone(c));
  const unmatchedIndices = new Set(mergedCards.map((_, i) => i));
  const incomingSorted = [...incoming.cards].sort((a, b) =>
    cardSortKey(a).localeCompare(cardSortKey(b))
  );

  for (const incCard of incomingSorted) {
    const candidates = Array.from(unmatchedIndices).map((idx) => mergedCards[idx]);
    const matched = pickCardMatch(incCard, candidates);
    if (matched) {
      const idx = mergedCards.findIndex((c) => c.id === matched.id);
      unmatchedIndices.delete(idx);
      cardIdMap[incCard.id] = matched.id;
      mergedCards[idx] = mergeCardRecords(matched, incCard);
    } else {
      cardIdMap[incCard.id] = incCard.id;
      mergedCards.push(clone(incCard));
    }
  }

  const mergedCustom: CustomBenefitRecord[] = base.customBenefits.map((b) => clone(b));
  const unmatchedCustomIndices = new Set(mergedCustom.map((_, i) => i));
  for (const incCustom of incoming.customBenefits) {
    const remappedCardId = incCustom.creditCardId
      ? (cardIdMap[incCustom.creditCardId] ?? incCustom.creditCardId)
      : null;
    const pool = Array.from(unmatchedCustomIndices).map((idx) => mergedCustom[idx]);
    const matched =
      (incCustom.syncKey
        ? pool.find((b) => b.syncKey && b.syncKey === incCustom.syncKey)
        : undefined) ??
      pool.find((b) => b.id === incCustom.id) ??
      pool.find(
        (b) =>
          (b.creditCardId ?? null) === remappedCardId &&
          b.description.trim().toLowerCase() === incCustom.description.trim().toLowerCase() &&
          b.frequency === incCustom.frequency &&
          b.startDate === incCustom.startDate
      );

    if (matched) {
      const idx = mergedCustom.findIndex((b) => b.id === matched.id);
      unmatchedCustomIndices.delete(idx);
      customIdMap[incCustom.id] = matched.id;
      const incomingNewer =
        Boolean(matched.updatedAt && incCustom.updatedAt) &&
        compareTimestamp(incCustom.updatedAt, matched.updatedAt) > 0;
      mergedCustom[idx] = {
        ...(incomingNewer ? clone(incCustom) : clone(matched)),
        id: matched.id,
        creditCardId: remappedCardId ?? matched.creditCardId,
        endDate: coalesceNullable(matched.endDate, incCustom.endDate, incomingNewer),
        ...(matched.syncKey ?? incCustom.syncKey
          ? { syncKey: matched.syncKey ?? incCustom.syncKey }
          : {}),
      };
    } else {
      customIdMap[incCustom.id] = incCustom.id;
      mergedCustom.push({
        ...clone(incCustom),
        creditCardId: remappedCardId,
      });
    }
  }

  // 3. Merge benefit statuses (preserving progress + tracking ID remaps)
  const statusByKey = new Map<string, BenefitStatusRecord>();
  for (const baseStatus of base.benefitStatuses) {
    statusByKey.set(statusNaturalKey(baseStatus), clone(baseStatus));
  }

  for (const incStatus of incoming.benefitStatuses) {
    const remappedCardId = incStatus.creditCardId
      ? (cardIdMap[incStatus.creditCardId] ?? incStatus.creditCardId)
      : null;
    const remappedCustomId = incStatus.customBenefitId
      ? (customIdMap[incStatus.customBenefitId] ?? incStatus.customBenefitId)
      : null;
    const remappedIncoming: BenefitStatusRecord = {
      ...clone(incStatus),
      creditCardId: remappedCardId,
      customBenefitId: remappedCustomId,
    };

    const key = statusNaturalKey(remappedIncoming);
    const existing = statusByKey.get(key);
    if (!existing) {
      statusIdMap[incStatus.id] = incStatus.id;
      statusByKey.set(key, remappedIncoming);
    } else {
      statusIdMap[incStatus.id] = existing.id;
      const { winner } = mergeBenefitStatusRecords(existing, remappedIncoming);
      statusByKey.set(key, winner);
    }
  }

  const mergedStatuses = Array.from(statusByKey.values());
  const activeStatusIds = new Set(mergedStatuses.map((s) => s.id));
  const resetStatusIds = new Set(
    mergedStatuses
      .filter((s) => !s.isCompleted && toCents(s.usedAmount) === 0)
      .map((s) => s.id)
  );

  // 4. Merge tracking preferences (supports TRACK tombstones when incoming is newer)
  const prefByKey = new Map<string, TrackingPreferenceRecord>();
  for (const pref of base.trackingPreferences) {
    prefByKey.set(trackingNaturalKey(pref), clone(pref));
  }
  for (const incPref of incoming.trackingPreferences) {
    const remapped: TrackingPreferenceRecord = {
      ...clone(incPref),
      creditCardId: incPref.creditCardId
        ? (cardIdMap[incPref.creditCardId] ?? incPref.creditCardId)
        : null,
      customBenefitId: incPref.customBenefitId
        ? (customIdMap[incPref.customBenefitId] ?? incPref.customBenefitId)
        : null,
    };
    const key = trackingNaturalKey(remapped);
    const existing = prefByKey.get(key);
    if (remapped.mode === BenefitTrackingMode.TRACK) {
      if (
        !existing ||
        !existing.updatedAt ||
        !remapped.updatedAt ||
        compareTimestamp(remapped.updatedAt, existing.updatedAt) >= 0
      ) {
        prefByKey.delete(key);
      }
      continue;
    }
    if (
      !existing ||
      !existing.updatedAt ||
      !remapped.updatedAt ||
      compareTimestamp(remapped.updatedAt, existing.updatedAt) >= 0
    ) {
      prefByKey.set(key, {
        ...remapped,
        id: existing?.id ?? remapped.id,
        ...(existing?.syncKey ?? remapped.syncKey
          ? { syncKey: existing?.syncKey ?? remapped.syncKey }
          : {}),
      });
    }
  }

  // 5. Merge & remap statementClaims, pruning claims for reset or nonexistent statuses
  const claimByKey = new Map<string, StatementClaimRecord>();
  for (const baseClaim of base.statementClaims) {
    if (!activeStatusIds.has(baseClaim.benefitStatusId) || resetStatusIds.has(baseClaim.benefitStatusId)) {
      continue;
    }
    claimByKey.set(`${baseClaim.benefitStatusId}|${baseClaim.lineFingerprint}`, clone(baseClaim));
  }
  for (const incClaim of incoming.statementClaims) {
    const mappedStatusId = statusIdMap[incClaim.benefitStatusId] ?? incClaim.benefitStatusId;
    if (!activeStatusIds.has(mappedStatusId) || resetStatusIds.has(mappedStatusId)) {
      continue;
    }
    const mappedCardId = incClaim.creditCardId
      ? (cardIdMap[incClaim.creditCardId] ?? incClaim.creditCardId)
      : null;
    const dedupeKey = `${mappedStatusId}|${incClaim.lineFingerprint}`;
    if (!claimByKey.has(dedupeKey)) {
      claimByKey.set(dedupeKey, {
        ...clone(incClaim),
        benefitStatusId: mappedStatusId,
        creditCardId: mappedCardId,
      });
    }
  }

  return {
    document: {
      schemaVersion: '2.0',
      revision: Math.max(base.revision, incoming.revision),
      updatedAt: now.toISOString(),
      catalogVersion: incoming.catalogVersion || base.catalogVersion,
      cards: mergedCards,
      customBenefits: mergedCustom,
      benefitStatuses: mergedStatuses,
      trackingPreferences: Array.from(prefByKey.values()),
      statementClaims: Array.from(claimByKey.values()),
      auditLog: clone(base.auditLog),
    },
    idMap: {
      cards: cardIdMap,
      customBenefits: customIdMap,
      benefitStatuses: statusIdMap,
    },
  };
}
