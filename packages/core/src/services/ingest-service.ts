// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { z } from 'zod';
import type { CatalogIndex } from '../catalog/catalog-index.js';
import type { StaticPredefinedCard } from '../catalog/static-catalog.js';
import { applyBenefitUsageMutation } from '../cycles/benefit-status-transitions.js';
import {
  buildBenefitTrackingModeMap,
  resolveBenefitTrackingMode,
} from '../cycles/benefit-tracking-modes.js';
import { validateCardDigits } from '../cycles/cardDisplayUtils.js';
import { matchesPlayerFilter, normalizePlayerLabel } from '../cycles/household-players.js';
import { InMemoryLedgerRepository } from '../repository/in-memory-repository.js';
import {
  BenefitTrackingModeSchema,
  IsoDateSchema,
  type CardRecord,
} from '../repository/ledger-schema.js';
import type {
  AtomicBatchOutcome,
  AuditMeta,
  BenefitUsageWrite,
  LedgerRepository,
  RunAtomicBatchOptions,
  RunAtomicBatchResult,
  UpdateCardInput,
} from '../repository/types.js';
import {
  CardLifecycleStatus,
  PerksCoreError,
  PerksErrorCode,
  type AmbiguousBenefitCandidate,
  type AmbiguousCardCandidate,
  type BenefitTrackingMode,
} from '../types/index.js';
import type { ReconcilerUnmatchedReasonsSummary } from '../reconciler/types.js';
import {
  reconcileStatementLines,
  type StructuredStatementLineInput,
} from './reconcile-service.js';
import {
  digitsMatch,
  enrichCardsWithDisplayNames,
  filterMatchingCards,
  normalizeQuery,
  resolveBenefitStatusSelector,
  resolveCatalogCardToken,
  resolveTrackingTargetSelector,
  toAmbiguousCardCandidate,
  type EnrichedCardRecord,
} from './selectors.js';
import { getWalletSummary } from './wallet-summary-service.js';

export const IngestBenefitStatusValueSchema = z.enum(['completed', 'unused', 'not_usable']);
export type IngestBenefitStatusValue = z.infer<typeof IngestBenefitStatusValueSchema>;

export const IngestBenefitItemSchema = z.object({
  benefitStatusId: z.string().optional().describe('Exact materialized benefit status ID.'),
  benefit: z
    .string()
    .optional()
    .describe('Natural benefit name or query (e.g. "Uber Cash", "Saks", "Equinox", "Annual Free Night Reward").'),
  benefitCatalogKey: z
    .string()
    .optional()
    .describe('Immutable catalog benefit key (benefit:...).'),
  occurrenceIndex: z
    .number()
    .int()
    .min(0)
    .max(11)
    .optional()
    .describe('Optional 0-based occurrence index when a benefit has multiple slots per cycle.'),
  status: IngestBenefitStatusValueSchema.optional().describe(
    'Direct cycle status: "completed", "unused", or "not_usable" (works for both monetary and non-monetary perks).'
  ),
  usedAmount: z
    .number()
    .finite()
    .min(0)
    .optional()
    .describe('Absolute used USD amount in this cycle (preferred for partial/exact monetary amounts).'),
  trackingMode: BenefitTrackingModeSchema.optional().describe(
    'Cycle-independent tracking preference: "TRACK", "AUTO_CLAIM", or "IGNORE".'
  ),
});
export type IngestBenefitItem = z.infer<typeof IngestBenefitItemSchema>;

export const IngestCardItemSchema = z.object({
  cardId: z.string().optional().describe('Optional existing wallet card ID.'),
  card: z
    .string()
    .optional()
    .describe('Shorthand, card name, nickname, or card digits (e.g. "Amex Plat", "vx", "Biz2", "10001").'),
  cardCatalogKey: z
    .string()
    .optional()
    .describe('Optional exact immutable card catalog key (card:...).'),
  nickname: z.string().optional().describe('Optional card nickname.'),
  playerLabel: z.string().optional().describe('Optional household player label (e.g. "P1", "P2").'),
  lastFourDigits: z
    .string()
    .optional()
    .describe('Card last 4 digits (or 4-5 digits for Amex).'),
  openedDate: z.string().optional().describe('Card opened date (YYYY-MM-DD).'),
  benefits: z
    .array(IngestBenefitItemSchema)
    .optional()
    .describe('Benefit tracking-mode and/or usage updates for this card.'),
});
export type IngestCardItem = z.infer<typeof IngestCardItemSchema>;

export const IngestStatementLineInputSchema = z.object({
  postedDate: z
    .string()
    .optional()
    .describe('Optional UTC posting date in YYYY-MM-DD format.'),
  description: z.string().min(1).describe('Statement credit description.'),
  amount: z
    .number()
    .finite()
    .min(0.01)
    .describe('Positive USD amount of the statement credit (e.g. 50 for a -$50 credit).'),
  cardDigitsHint: z
    .string()
    .optional()
    .describe('Optional card last 4 or 5 digits.'),
  cardMemberHint: z.string().optional().describe('Optional cardholder / member name.'),
  cardProductHint: z.string().optional().describe('Optional card product name.'),
});
export type IngestStatementLineInput = z.infer<typeof IngestStatementLineInputSchema>;

export const IngestBenefitStatusInputShape = {
  cards: z
    .array(IngestCardItemSchema)
    .optional()
    .describe('Structured card and benefit status updates to match/create and apply.'),
  statementText: z
    .string()
    .optional()
    .describe('Optional raw CSV, TSV, or statement text to reconcile after card updates.'),
  statementLines: z
    .array(IngestStatementLineInputSchema)
    .optional()
    .describe('Optional pre-extracted positive-USD statement credit lines to reconcile.'),
  createMissingCards: z
    .boolean()
    .optional()
    .default(true)
    .describe('Default true: creates cards missing from wallet while reusing existing matches without duplicating.'),
  dryRun: z
    .boolean()
    .optional()
    .default(false)
    .describe('Default false: direct single-call deterministic write. Set true to preview without mutating.'),
  expectedRevision: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Optional CAS ledger revision guard.'),
  idempotencyKey: z
    .string()
    .min(1)
    .optional()
    .describe('Deterministic key so retries replay cleanly without double-applying.'),
};

export const IngestBenefitStatusInputSchema = z.object(IngestBenefitStatusInputShape);

export interface IngestBenefitStatusServiceInput {
  cards?: IngestCardItem[];
  statementText?: string;
  statementLines?: IngestStatementLineInput[];
  createMissingCards?: boolean;
  dryRun?: boolean;
  expectedRevision?: number;
  idempotencyKey?: string;
  audit?: AuditMeta;
  now?: Date;
}

export interface IngestCardCreatedReceipt {
  id: string;
  displayName: string;
  cardCatalogKey: string;
  lastFourDigits: string | null;
  nickname: string | null;
  playerLabel: string | null;
  cyclesMaterialized: number;
}

export interface IngestCardMatchedReceipt {
  id: string;
  displayName: string;
}

export interface IngestBenefitSnapshot {
  usedAmount: number;
  isCompleted: boolean;
  isNotUsable: boolean;
}

export interface IngestBenefitUpdatedReceipt {
  benefitStatusId: string;
  cardDisplayName: string | null;
  benefitDescription: string;
  before: IngestBenefitSnapshot;
  after: IngestBenefitSnapshot;
  maxAmount: number | null;
  cycleEndDate: string;
}

export interface IngestTrackingModeUpdatedReceipt {
  cardDisplayName: string | null;
  benefitDescription: string;
  mode: BenefitTrackingMode;
}

export interface IngestStatementAmbiguousCredit {
  postedDate: string | null;
  description: string;
  amount: number;
  cardDigitsHint: string | null;
  candidates: Array<{
    benefitStatusId: string;
    cardDisplayName: string | null;
    benefitDescription: string;
    remainingAmount: number;
  }>;
}

export interface IngestStatementReconciliationSummary {
  appliedCount: number;
  alreadyClaimedCount: number;
  totalRecordedAmount: number;
  ambiguousCredits: IngestStatementAmbiguousCredit[];
  unmatchedCount: number;
  unmatchedReasons?: ReconcilerUnmatchedReasonsSummary;
}

export type IngestDisambiguationItem =
  | {
      kind: 'card';
      query: string;
      reason: string;
      candidates: AmbiguousCardCandidate[];
    }
  | {
      kind: 'benefit';
      cardId: string | null;
      cardDisplayName: string | null;
      query: string;
      reason: string;
      candidates: AmbiguousBenefitCandidate[];
    };

export interface IngestUnresolvedSuggestion {
  key: string;
  label: string;
}

export interface IngestUnresolvedItem {
  kind: 'card' | 'benefit';
  cardDisplayName?: string | null;
  query: string;
  reason: string;
  suggestions: IngestUnresolvedSuggestion[];
}

export interface IngestWalletTotals {
  cardCount: number;
  claimedUsd: number;
  remainingUsd: number;
  annualFeesUsd: number;
  netRoiUsd: number;
  expiringWithin30DaysCount: number;
}

export interface IngestBenefitStatusResult {
  applied: boolean;
  replayed: boolean;
  auditId: string | null;
  revision: number;
  cardsCreated: IngestCardCreatedReceipt[];
  cardsMatched: IngestCardMatchedReceipt[];
  benefitsUpdated: IngestBenefitUpdatedReceipt[];
  trackingModesUpdated: IngestTrackingModeUpdatedReceipt[];
  statementReconciliation?: IngestStatementReconciliationSummary;
  needsDisambiguation: IngestDisambiguationItem[];
  unresolved: IngestUnresolvedItem[];
  walletTotals: IngestWalletTotals;
}

type IngestReceiptBody = Omit<
  IngestBenefitStatusResult,
  'applied' | 'replayed' | 'auditId' | 'revision'
>;

type CatalogCardResolution =
  | { kind: 'matched'; card: StaticPredefinedCard }
  | { kind: 'ambiguous'; candidates: StaticPredefinedCard[] }
  | { kind: 'unresolved'; suggestions: StaticPredefinedCard[] }
  | { kind: 'none' };

function roundUsd(value: number): number {
  return Math.round(value * 100) / 100;
}

function validateOptionalIsoDate(
  value: string | undefined,
  field: string
): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = IsoDateSchema.safeParse(trimmed);
  if (!parsed.success) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid ${field} "${value}"; expected YYYY-MM-DD.`
    );
  }
  return parsed.data;
}

/**
 * H8: Extract embedded 4- or 5-digit card numbers without mistaking bare calendar years
 * (`"CSR 2026"`) for card digits. Accepts explicit markers (`••1008`, `ending in 1008`,
 * `x1008`, `*1008`, `#1008` excluded for copy syntax) or trailing 5-digit / non-year 4-digit suffixes.
 */
function extractEmbeddedCardDigits(rawCard: string | null): {
  digits: string | null;
  stripped: string | null;
} {
  if (!rawCard) return { digits: null, stripped: null };
  const trimmed = rawCard.trim();
  if (/^\d{4,5}$/.test(trimmed) || /#\d+\b/.test(trimmed)) {
    return { digits: null, stripped: null };
  }

  const explicitMatch = trimmed.match(
    /(?:^|\s)(?:ending(?:\s+in)?\s+|•+|[*x])(\d{4,5})(?=$|\s)/i
  );
  if (explicitMatch && explicitMatch[1]) {
    const stripped = trimmed
      .replace(explicitMatch[0], ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { digits: explicitMatch[1], stripped: stripped || null };
  }

  const bareTrailingMatch = trimmed.match(/(?:^|\s)(\d{4,5})(?=$|\s)/);
  if (bareTrailingMatch && bareTrailingMatch[1]) {
    const candidate = bareTrailingMatch[1];
    const isLikelyCalendarYear = candidate.length === 4 && /^(?:19|20)\d{2}$/.test(candidate);
    if (!isLikelyCalendarYear) {
      const stripped = trimmed
        .replace(bareTrailingMatch[0], ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return { digits: candidate, stripped: stripped || null };
    }
  }

  return { digits: null, stripped: null };
}

function resolveCatalogCardForIngest(
  rawCatalogKey: string | null,
  rawCard: string | null,
  catalog: CatalogIndex
): CatalogCardResolution {
  if (rawCatalogKey) {
    const exact = catalog.getCardByKey(rawCatalogKey);
    if (exact) {
      return { kind: 'matched', card: exact };
    }
    const suggestions = catalog.listCards({ query: rawCatalogKey }).slice(0, 5);
    return { kind: 'unresolved', suggestions };
  }

  if (!rawCard) {
    return { kind: 'none' };
  }

  const direct = resolveCatalogCardToken(rawCard, catalog);
  if (direct.kind === 'matched') {
    return { kind: 'matched', card: direct.card };
  }

  // H8: Try stripped embedded card digits ("Amex Plat 10001", "plat ••1008") before falling back.
  const embedded = extractEmbeddedCardDigits(rawCard);
  if (embedded.stripped && embedded.stripped !== rawCard.trim()) {
    const stripped = resolveCatalogCardToken(embedded.stripped, catalog);
    if (stripped.kind === 'matched') {
      return { kind: 'matched', card: stripped.card };
    }
    if (stripped.kind === 'ambiguous') {
      return { kind: 'ambiguous', candidates: stripped.candidates };
    }
  }

  if (direct.kind === 'ambiguous') {
    return { kind: 'ambiguous', candidates: direct.candidates };
  }

  return { kind: 'unresolved', suggestions: direct.suggestions };
}

function suggestCardBenefits(
  cardCatalogKey: string | null,
  query: string,
  catalog: CatalogIndex,
  activeBenefitKeys?: ReadonlySet<string>
): IngestUnresolvedSuggestion[] {
  if (!cardCatalogKey) return [];
  const card = catalog.getCardByKey(cardCatalogKey);
  if (!card) return [];

  const normQuery = normalizeQuery(query);
  const tokens = normQuery ? normQuery.split(' ').filter(Boolean) : [];
  const pool =
    activeBenefitKeys && activeBenefitKeys.size > 0
      ? card.benefits.filter((b) => activeBenefitKeys.has(b.catalogKey))
      : card.benefits;
  const sourceBenefits = pool.length > 0 ? pool : card.benefits;

  const ranked = sourceBenefits
    .map((benefit) => {
      const hay = normalizeQuery(`${benefit.description} ${benefit.category} ${benefit.catalogKey}`);
      let score = 0;
      if (normQuery && hay.includes(normQuery)) score += 50;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 10;
      }
      return { benefit, score };
    })
    .sort((a, b) => b.score - a.score || a.benefit.description.localeCompare(b.benefit.description));

  const matching = ranked.filter((r) => r.score > 0);
  const slice = (matching.length > 0 ? matching : ranked).slice(0, 5);
  return slice.map((r) => ({
    key: r.benefit.catalogKey,
    label: r.benefit.description,
  }));
}

function matchesPlayerOrUnlabeled(card: EnrichedCardRecord, player: string | null): boolean {
  if (!player) return true;
  return card.resolvedPlayerLabel === null || matchesPlayerFilter(card, player);
}

function narrowByPlayerIfHelpful(
  cards: EnrichedCardRecord[],
  player: string | null
): EnrichedCardRecord[] {
  if (!player || cards.length <= 1) return cards;
  const exact = cards.filter((c) => matchesPlayerFilter(c, player));
  return exact.length > 0 ? exact : cards;
}

function computeIngestBenefitWrite(
  statusId: string,
  currentState: {
    usedAmount: number;
    isCompleted: boolean;
    claimSource: 'USER' | 'AUTO' | null;
  },
  trackingMode: BenefitTrackingMode,
  maxAmount: number | null,
  item: IngestBenefitItem,
  now: Date
): BenefitUsageWrite {
  if (item.status === 'unused' && item.usedAmount !== undefined && item.usedAmount > 0) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Cannot combine status "unused" with a positive usedAmount.'
    );
  }
  if (item.status === undefined && item.usedAmount === undefined) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Provide status, usedAmount, or trackingMode for each benefit entry.'
    );
  }

  const mappedStatus =
    item.status === 'unused'
      ? 'open'
      : item.status === 'not_usable'
        ? 'not_usable'
        : item.status === 'completed'
          ? 'completed'
          : undefined;

  const mutation = applyBenefitUsageMutation(
    {
      usedAmount: currentState.usedAmount,
      isCompleted: currentState.isCompleted,
      maxAmount,
      trackingMode,
    },
    {
      ...(mappedStatus !== undefined ? { status: mappedStatus } : {}),
      ...(item.usedAmount !== undefined ? { usedAmount: item.usedAmount } : {}),
    },
    now
  );

  return {
    benefitStatusId: statusId,
    usedAmount: mutation.usedAmount,
    isCompleted: mutation.isCompleted,
    completedAt: mutation.completedAt ? mutation.completedAt.toISOString() : null,
    isNotUsable: mutation.isNotUsable,
    claimSource: mutation.claimSource,
  };
}

interface PendingCreatedCard {
  id: string;
  cardCatalogKey: string;
  lastFourDigits: string | null;
  nickname: string | null;
  playerLabel: string | null;
  cyclesMaterialized: number;
}

interface PendingBenefitUpdate {
  benefitStatusId: string;
  cardId: string | null;
  fallbackCardDisplayName: string | null;
  benefitDescription: string;
  before: IngestBenefitSnapshot;
  after: IngestBenefitSnapshot;
  maxAmount: number | null;
  cycleEndDate: string;
}

interface PendingTrackingUpdate {
  cardId: string | null;
  fallbackCardDisplayName: string | null;
  benefitDescription: string;
  mode: BenefitTrackingMode;
}

/**
 * First-class structured ingestion service shared by Local MCP/CLI and Web Remote MCP.
 * Turns any agent-normalized card list, benefit statuses, tracking modes, and optional
 * statement lines/text into a single deterministic, idempotent, undoable batch write.
 */
export async function ingestBenefitStatus(
  repo: LedgerRepository,
  catalog: CatalogIndex,
  input: IngestBenefitStatusServiceInput
): Promise<IngestBenefitStatusResult> {
  const cardsInput = input.cards ?? [];
  const hasCards = cardsInput.length > 0;
  const hasStatementText =
    typeof input.statementText === 'string' && input.statementText.trim().length > 0;
  const hasStatementLines =
    Array.isArray(input.statementLines) && input.statementLines.length > 0;

  if (!hasCards && !hasStatementText && !hasStatementLines) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Provide at least one card entry in cards[], statementText, or statementLines to ingest.'
    );
  }

  const now = input.now ?? new Date();
  const createMissingCards = input.createMissingCards ?? true;
  const dryRun = input.dryRun ?? false;
  const audit: AuditMeta = input.audit ?? {
    actor: 'agent',
    toolName: 'ingest_benefit_status',
    idempotencyKey: input.idempotencyKey,
  };

  const internalAudit: AuditMeta = {
    actor: audit.actor,
    ...(audit.clientName ? { clientName: audit.clientName } : {}),
    toolName: audit.toolName,
  };

  const executor = async (
    staging: LedgerRepository
  ): Promise<AtomicBatchOutcome<IngestReceiptBody>> => {
    await staging.ensureCyclesMaterialized(now, catalog);

    let mutated = false;
    const targetIds = new Set<string>();
    const createdById = new Map<string, PendingCreatedCard>();
    const matchedIds = new Set<string>();
    const pendingBenefitsUpdated: PendingBenefitUpdate[] = [];
    const pendingTrackingUpdated: PendingTrackingUpdate[] = [];
    const needsDisambiguation: IngestDisambiguationItem[] = [];
    const unresolved: IngestUnresolvedItem[] = [];

    const describeTrackingTarget = (
      target: {
        creditCardId: string | null;
        benefitCatalogKey: string | null;
        customBenefitId: string | null;
      },
      customBenefits: ReadonlyArray<{ id: string; description: string }>
    ): string => {
      if (target.benefitCatalogKey) {
        return (
          catalog.getBenefitByKey(target.benefitCatalogKey)?.benefit.description ??
          target.benefitCatalogKey
        );
      }
      if (target.customBenefitId) {
        return (
          customBenefits.find((b) => b.id === target.customBenefitId)?.description ??
          target.customBenefitId
        );
      }
      return 'Unknown benefit';
    };

    const applyBenefitsForCard = async (
      targetCard: EnrichedCardRecord | null,
      benefits: readonly IngestBenefitItem[]
    ): Promise<void> => {
      for (const bItem of benefits) {
        const hasTracking = bItem.trackingMode !== undefined;
        const hasUsage = bItem.status !== undefined || bItem.usedAmount !== undefined;
        if (!hasTracking && !hasUsage) {
          throw new PerksCoreError(
            PerksErrorCode.VALIDATION_ERROR,
            `Benefit entry "${bItem.benefit ?? bItem.benefitCatalogKey ?? bItem.benefitStatusId ?? 'item'}" must specify status, usedAmount, or trackingMode.`
          );
        }

        const explicitStatusId = bItem.benefitStatusId?.trim() || undefined;
        const explicitBenefitKey = bItem.benefitCatalogKey?.trim() || undefined;
        const rawBenefitQuery = bItem.benefit?.trim() || undefined;
        const benefitQueryLabel =
          rawBenefitQuery ?? explicitBenefitKey ?? explicitStatusId ?? 'benefit';

        if (!targetCard && !explicitStatusId) {
          unresolved.push({
            kind: 'benefit',
            cardDisplayName: null,
            query: benefitQueryLabel,
            reason: 'Card selector or benefitStatusId is required.',
            suggestions: [],
          });
          continue;
        }

        let state = await staging.loadWalletState(now);
        const nowMs = now.getTime();
        const activeBenefitKeysForCard = targetCard
          ? new Set(
              state.benefitStatuses
                .filter(
                  (s) =>
                    s.creditCardId === targetCard.id &&
                    s.benefitCatalogKey !== null &&
                    Date.parse(s.cycleStartDate) <= nowMs &&
                    Date.parse(s.cycleEndDate) >= nowMs
                )
                .map((s) => s.benefitCatalogKey!)
            )
          : undefined;

        if (explicitStatusId && targetCard) {
          const foundStatus = state.benefitStatuses.find((s) => s.id === explicitStatusId);
          if (!foundStatus) {
            unresolved.push({
              kind: 'benefit',
              cardDisplayName: targetCard.displayName,
              query: explicitStatusId,
              reason: `Benefit status not found: ${explicitStatusId}`,
              suggestions: suggestCardBenefits(
                targetCard.cardCatalogKey,
                benefitQueryLabel,
                catalog,
                activeBenefitKeysForCard
              ),
            });
            continue;
          }
          if (foundStatus.creditCardId !== targetCard.id) {
            unresolved.push({
              kind: 'benefit',
              cardDisplayName: targetCard.displayName,
              query: explicitStatusId,
              reason: `Benefit status ${explicitStatusId} does not belong to ${targetCard.displayName}.`,
              suggestions: suggestCardBenefits(
                targetCard.cardCatalogKey,
                benefitQueryLabel,
                catalog,
                activeBenefitKeysForCard
              ),
            });
            continue;
          }
        }

        const selector = {
          benefitStatusId: explicitStatusId,
          cardId: targetCard?.id,
          benefitCatalogKey: explicitBenefitKey,
          benefitQuery: rawBenefitQuery,
          occurrenceIndex: bItem.occurrenceIndex,
          preferClaimed: bItem.status === 'unused',
        };

        // 1. Apply trackingMode first (so subsequent usage edits override AUTO_CLAIM cleanly)
        if (hasTracking && bItem.trackingMode !== undefined) {
          let trackingTarget;
          try {
            trackingTarget = resolveTrackingTargetSelector(state, catalog, now, selector);
          } catch (error) {
            if (error instanceof PerksCoreError) {
              if (error.code === PerksErrorCode.AMBIGUOUS_BENEFIT) {
                needsDisambiguation.push({
                  kind: 'benefit',
                  cardId: targetCard?.id ?? null,
                  cardDisplayName: targetCard?.displayName ?? null,
                  query: benefitQueryLabel,
                  reason: error.message,
                  candidates: (error.candidates ?? []) as AmbiguousBenefitCandidate[],
                });
                continue;
              }
              if (error.code === PerksErrorCode.NOT_FOUND) {
                unresolved.push({
                  kind: 'benefit',
                  cardDisplayName: targetCard?.displayName ?? null,
                  query: benefitQueryLabel,
                  reason: error.message,
                  suggestions: suggestCardBenefits(
                    targetCard?.cardCatalogKey ?? null,
                    benefitQueryLabel,
                    catalog,
                    activeBenefitKeysForCard
                  ),
                });
                continue;
              }
            }
            throw error;
          }

          const trackingMap = buildBenefitTrackingModeMap(
            state.trackingPreferences.map((pref) => ({
              creditCardId: pref.creditCardId,
              benefitCatalogKey: pref.benefitCatalogKey,
              customBenefitId: pref.customBenefitId,
              mode: pref.mode,
            }))
          );
          const currentMode = resolveBenefitTrackingMode(trackingMap, trackingTarget);
          if (currentMode !== bItem.trackingMode) {
            const setResult = await staging.setTrackingMode(
              trackingTarget,
              bItem.trackingMode,
              now,
              internalAudit,
              catalog
            );
            mutated = true;
            targetIds.add(setResult.trackingPreference.id);
            for (const updatedOpen of setResult.updatedOpenStatuses) {
              targetIds.add(updatedOpen.id);
            }
            pendingTrackingUpdated.push({
              cardId: trackingTarget.creditCardId,
              fallbackCardDisplayName: targetCard?.displayName ?? null,
              benefitDescription: describeTrackingTarget(trackingTarget, state.customBenefits),
              mode: bItem.trackingMode,
            });
            state = await staging.loadWalletState(now);
          }
        }

        // 2. Apply explicit status / usedAmount update
        if (hasUsage) {
          let resolved;
          try {
            resolved = resolveBenefitStatusSelector(state, catalog, now, selector);
          } catch (error) {
            if (error instanceof PerksCoreError) {
              if (error.code === PerksErrorCode.AMBIGUOUS_BENEFIT) {
                needsDisambiguation.push({
                  kind: 'benefit',
                  cardId: targetCard?.id ?? null,
                  cardDisplayName: targetCard?.displayName ?? null,
                  query: benefitQueryLabel,
                  reason: error.message,
                  candidates: (error.candidates ?? []) as AmbiguousBenefitCandidate[],
                });
                continue;
              }
              if (error.code === PerksErrorCode.NOT_FOUND) {
                unresolved.push({
                  kind: 'benefit',
                  cardDisplayName: targetCard?.displayName ?? null,
                  query: benefitQueryLabel,
                  reason: error.message,
                  suggestions: suggestCardBenefits(
                    targetCard?.cardCatalogKey ?? null,
                    benefitQueryLabel,
                    catalog,
                    activeBenefitKeysForCard
                  ),
                });
                continue;
              }
            }
            throw error;
          }

          const latestTrackingMap = buildBenefitTrackingModeMap(
            state.trackingPreferences.map((pref) => ({
              creditCardId: pref.creditCardId,
              benefitCatalogKey: pref.benefitCatalogKey,
              customBenefitId: pref.customBenefitId,
              mode: pref.mode,
            }))
          );
          const resolvedTrackingMode = resolveBenefitTrackingMode(latestTrackingMap, {
            creditCardId: resolved.status.creditCardId,
            benefitCatalogKey: resolved.status.benefitCatalogKey,
            customBenefitId: resolved.status.customBenefitId,
          });

          const write = computeIngestBenefitWrite(
            resolved.status.id,
            {
              usedAmount: resolved.status.usedAmount,
              isCompleted: resolved.status.isCompleted,
              claimSource: resolved.status.claimSource,
            },
            resolvedTrackingMode,
            resolved.maxAmount,
            bItem,
            now
          );

          const before = resolved.status;
          const changed =
            roundUsd(before.usedAmount) !== write.usedAmount ||
            before.isCompleted !== write.isCompleted ||
            before.isNotUsable !== write.isNotUsable ||
            before.claimSource !== write.claimSource;

          if (changed) {
            await staging.applyBenefitUsageUpdates([write], {
              audit: internalAudit,
              now,
            });
            mutated = true;
            targetIds.add(resolved.status.id);

            const normalizedMaxAmount =
              resolved.maxAmount !== null && resolved.maxAmount > 0
                ? roundUsd(resolved.maxAmount)
                : null;

            pendingBenefitsUpdated.push({
              benefitStatusId: resolved.status.id,
              cardId: resolved.card?.id ?? null,
              fallbackCardDisplayName: resolved.card?.displayName ?? null,
              benefitDescription: resolved.description,
              before: {
                usedAmount: roundUsd(before.usedAmount),
                isCompleted: before.isCompleted,
                isNotUsable: before.isNotUsable,
              },
              after: {
                usedAmount: write.usedAmount,
                isCompleted: write.isCompleted,
                isNotUsable: write.isNotUsable,
              },
              maxAmount: normalizedMaxAmount,
              cycleEndDate: resolved.status.cycleEndDate.slice(0, 10),
            });
          }
        }
      }
    };

    // Process each structured card item in order
    for (const item of cardsInput) {
      const explicitCardId = item.cardId?.trim() || null;
      const rawCard = item.card?.trim() || null;
      const rawCatalogKey = item.cardCatalogKey?.trim() || null;
      const normNickname = item.nickname?.trim() || null;
      const normDigits = item.lastFourDigits?.trim() || null;
      const normPlayer = normalizePlayerLabel(item.playerLabel);
      const normOpenedDate = validateOptionalIsoDate(item.openedDate, 'openedDate');
      const embeddedDigits =
        !explicitCardId && !normDigits ? extractEmbeddedCardDigits(rawCard).digits : null;
      const effectiveDigits = normDigits ?? embeddedDigits;
      const cardQueryLabel =
        rawCard ?? rawCatalogKey ?? normNickname ?? normDigits ?? explicitCardId ?? 'card';

      const currentState = await staging.loadWalletState(now);
      const enrichedAll = enrichCardsWithDisplayNames(currentState.cards);
      const activeCards = enrichedAll.filter(
        (c) => c.lifecycleStatus === CardLifecycleStatus.ACTIVE
      );

      // Card-less benefitStatusId-only item
      if (
        !explicitCardId &&
        !rawCard &&
        !rawCatalogKey &&
        !normNickname &&
        !normDigits &&
        !normPlayer
      ) {
        if (item.benefits && item.benefits.length > 0) {
          await applyBenefitsForCard(null, item.benefits);
        } else {
          unresolved.push({
            kind: 'card',
            query: '',
            reason: 'Card entry had no card selector and no benefits.',
            suggestions: [],
          });
        }
        continue;
      }

      let resolvedCard: EnrichedCardRecord | null = null;
      let wasCreatedHere = false;

      // 1. Explicit cardId
      if (explicitCardId) {
        const found = enrichedAll.find((c) => c.id === explicitCardId) ?? null;
        if (!found) {
          unresolved.push({
            kind: 'card',
            query: explicitCardId,
            reason: `Card ID not found in wallet: ${explicitCardId}`,
            suggestions: [],
          });
          continue;
        }
        resolvedCard = found;
      } else {
        // 2. Resolve optional catalog card upfront
        const catalogRes = resolveCatalogCardForIngest(rawCatalogKey, rawCard, catalog);
        if (rawCatalogKey && catalogRes.kind !== 'matched') {
          unresolved.push({
            kind: 'card',
            query: rawCatalogKey,
            reason: `Unknown cardCatalogKey: ${rawCatalogKey}`,
            suggestions:
              catalogRes.kind === 'unresolved'
                ? catalogRes.suggestions.map((c) => ({ key: c.catalogKey, label: c.name }))
                : [],
          });
          continue;
        }
        const resolvedCatalogCard = catalogRes.kind === 'matched' ? catalogRes.card : null;
        const catalogSuggestions: IngestUnresolvedSuggestion[] =
          catalogRes.kind === 'matched'
            ? [{ key: catalogRes.card.catalogKey, label: catalogRes.card.name }]
            : catalogRes.kind === 'ambiguous'
              ? catalogRes.candidates.map((c) => ({ key: c.catalogKey, label: c.name }))
              : catalogRes.kind === 'unresolved'
                ? catalogRes.suggestions.map((c) => ({ key: c.catalogKey, label: c.name }))
                : [];

        // 3. Smart existing wallet matching (explicit/embedded `effectiveDigits` computed above)
        let ambiguousCandidates: EnrichedCardRecord[] | null = null;
        let skipCreationBecauseDigitsOnly = false;
        let skipCopyFallback = false;

        if (effectiveDigits) {
          let digitMatches = activeCards.filter((c) =>
            digitsMatch(c.lastFourDigits, effectiveDigits)
          );
          if (resolvedCatalogCard) {
            digitMatches = digitMatches.filter(
              (c) => c.cardCatalogKey === resolvedCatalogCard.catalogKey
            );
          }
          if (normPlayer) {
            digitMatches = narrowByPlayerIfHelpful(
              digitMatches.filter((c) => matchesPlayerOrUnlabeled(c, normPlayer)),
              normPlayer
            );
          }
          if (normNickname && digitMatches.length > 1) {
            const nickNarrow = digitMatches.filter(
              (c) => c.nickname && normalizeQuery(c.nickname) === normalizeQuery(normNickname)
            );
            if (nickNarrow.length > 0) digitMatches = nickNarrow;
          }

          if (digitMatches.length === 1) {
            resolvedCard = digitMatches[0];
          } else if (digitMatches.length > 1) {
            ambiguousCandidates = digitMatches;
          } else if (normNickname) {
            // Allow matching an existing nicknamed card that has no digits yet so we enrich it instead of duplicating
            let nickMatches = activeCards.filter(
              (c) =>
                c.nickname &&
                normalizeQuery(c.nickname) === normalizeQuery(normNickname) &&
                !c.lastFourDigits
            );
            if (resolvedCatalogCard) {
              nickMatches = nickMatches.filter(
                (c) => c.cardCatalogKey === resolvedCatalogCard.catalogKey
              );
            }
            if (normPlayer) {
              nickMatches = narrowByPlayerIfHelpful(
                nickMatches.filter((c) => matchesPlayerOrUnlabeled(c, normPlayer)),
                normPlayer
              );
            }
            if (nickMatches.length === 1) {
              resolvedCard = nickMatches[0];
            } else if (nickMatches.length > 1) {
              ambiguousCandidates = nickMatches;
            }
          } else if (resolvedCatalogCard) {
            // H8: If digits had 0 matches, check existing digitless active cards of the same catalog card
            // so we enrich an existing card instead of silently creating a duplicate.
            let digitlessMatches = activeCards.filter(
              (c) => c.cardCatalogKey === resolvedCatalogCard.catalogKey && !c.lastFourDigits
            );
            if (normPlayer) {
              digitlessMatches = narrowByPlayerIfHelpful(
                digitlessMatches.filter((c) => matchesPlayerOrUnlabeled(c, normPlayer)),
                normPlayer
              );
            }
            if (digitlessMatches.length === 1) {
              resolvedCard = digitlessMatches[0];
            } else if (digitlessMatches.length > 1) {
              ambiguousCandidates = digitlessMatches;
            }
          }
        } else if (normNickname) {
          let nickMatches = activeCards.filter(
            (c) => c.nickname && normalizeQuery(c.nickname) === normalizeQuery(normNickname)
          );
          if (resolvedCatalogCard) {
            nickMatches = nickMatches.filter(
              (c) => c.cardCatalogKey === resolvedCatalogCard.catalogKey
            );
          }
          if (normPlayer) {
            nickMatches = narrowByPlayerIfHelpful(
              nickMatches.filter((c) => matchesPlayerOrUnlabeled(c, normPlayer)),
              normPlayer
            );
          }
          if (nickMatches.length === 1) {
            resolvedCard = nickMatches[0];
          } else if (nickMatches.length > 1) {
            ambiguousCandidates = nickMatches;
          }
        } else {
          // Neither explicit/embedded lastFourDigits nor explicit nickname provided
          // 3c-1. Exact nickname match via `card` field (e.g. card: "Biz2" or "Schwab")
          if (rawCard) {
            const normRaw = normalizeQuery(rawCard);
            const exactNickMatches = activeCards.filter(
              (c) =>
                c.nickname &&
                normalizeQuery(c.nickname) === normRaw &&
                (!normPlayer || matchesPlayerFilter(c, normPlayer))
            );
            if (exactNickMatches.length === 1) {
              resolvedCard = exactNickMatches[0];
            } else if (exactNickMatches.length > 1) {
              ambiguousCandidates = exactNickMatches;
            }
          }

          // 3c-2. Direct 4- or 5-digit card query (e.g. card: "10001")
          if (!resolvedCard && !ambiguousCandidates && rawCard && /^\d{4,5}$/.test(rawCard)) {
            const digitQueryMatches = activeCards.filter(
              (c) =>
                digitsMatch(c.lastFourDigits, rawCard) &&
                (!normPlayer || matchesPlayerFilter(c, normPlayer))
            );
            if (digitQueryMatches.length === 1) {
              resolvedCard = digitQueryMatches[0];
            } else if (digitQueryMatches.length > 1) {
              ambiguousCandidates = digitQueryMatches;
            } else {
              skipCreationBecauseDigitsOnly = true;
            }
          }

          // 3c-3. Explicit copy number (#N) or exact disambiguated displayName match
          if (!resolvedCard && !ambiguousCandidates && !skipCreationBecauseDigitsOnly && rawCard) {
            const hasCopyNumber = /#\d+\b/.test(rawCard);
            const exactDisplayMatches = activeCards.filter(
              (c) =>
                normalizeQuery(c.displayName) === normalizeQuery(rawCard) &&
                c.displayName !== c.name &&
                (!normPlayer || matchesPlayerFilter(c, normPlayer))
            );
            if (exactDisplayMatches.length === 1) {
              resolvedCard = exactDisplayMatches[0];
            } else if (exactDisplayMatches.length > 1) {
              ambiguousCandidates = exactDisplayMatches;
            } else if (hasCopyNumber) {
              const filtered = filterMatchingCards(
                activeCards,
                {
                  cardQuery: rawCard,
                  playerLabel: normPlayer ?? undefined,
                },
                catalog
              );
              if (filtered.length === 1) {
                resolvedCard = filtered[0];
              } else if (filtered.length > 1) {
                ambiguousCandidates = filtered;
              } else {
                skipCopyFallback = true;
              }
            }
          }

          // 3c-4. Unambiguous single copy of resolved catalog card (+ playerLabel if supplied)
          if (
            !resolvedCard &&
            !ambiguousCandidates &&
            !skipCreationBecauseDigitsOnly &&
            !skipCopyFallback
          ) {
            if (resolvedCatalogCard) {
              let copies = activeCards.filter(
                (c) => c.cardCatalogKey === resolvedCatalogCard.catalogKey
              );
              if (normPlayer) {
                copies = copies.filter((c) => matchesPlayerFilter(c, normPlayer));
              }
              if (copies.length === 1) {
                resolvedCard = copies[0];
              } else if (copies.length > 1) {
                ambiguousCandidates = copies;
              }
            } else if (rawCard) {
              // Fallback: check if an ambiguous family name (e.g. "Hilton") matches wallet cards
              const walletFallback = filterMatchingCards(
                activeCards,
                {
                  cardQuery: rawCard,
                  playerLabel: normPlayer ?? undefined,
                },
                catalog
              );
              if (walletFallback.length === 1) {
                resolvedCard = walletFallback[0];
              } else if (walletFallback.length > 1) {
                ambiguousCandidates = walletFallback;
              }
            }
          }
        }

        if (ambiguousCandidates && ambiguousCandidates.length > 1) {
          needsDisambiguation.push({
            kind: 'card',
            query: cardQueryLabel,
            reason: `Multiple existing cards match "${cardQueryLabel}". Specify cardId, lastFourDigits, nickname, or playerLabel.`,
            candidates: ambiguousCandidates.map(toAmbiguousCardCandidate),
          });
          continue;
        }

        // 4. Create missing card if allowed and catalog card was resolved
        if (!resolvedCard) {
          if (skipCreationBecauseDigitsOnly || skipCopyFallback) {
            unresolved.push({
              kind: 'card',
              query: cardQueryLabel,
              reason: skipCopyFallback
                ? `No active card in wallet matched "${rawCard}".`
                : `No active card in wallet ends in "${rawCard}". Provide card name or cardCatalogKey to create a new card.`,
              suggestions: [],
            });
            continue;
          }
          if (!resolvedCatalogCard) {
            unresolved.push({
              kind: 'card',
              query: cardQueryLabel,
              reason:
                catalogRes.kind === 'ambiguous'
                  ? `Card "${cardQueryLabel}" matches multiple catalog products. Specify an exact card name or cardCatalogKey.`
                  : `Could not match "${cardQueryLabel}" to an existing wallet card or catalog card.`,
              suggestions: catalogSuggestions,
            });
            continue;
          }
          if (!createMissingCards) {
            unresolved.push({
              kind: 'card',
              query: cardQueryLabel,
              reason: `No matching ${resolvedCatalogCard.name} in wallet and createMissingCards is false.`,
              suggestions: catalogSuggestions,
            });
            continue;
          }

          const createDigits = effectiveDigits;
          if (createDigits) {
            const check = validateCardDigits(createDigits, resolvedCatalogCard.issuer);
            if (!check.valid) {
              throw new PerksCoreError(
                PerksErrorCode.VALIDATION_ERROR,
                `${resolvedCatalogCard.name}: ${check.error ?? 'Invalid lastFourDigits.'}`
              );
            }
          }

          const created = await staging.createCards(
            [
              {
                cardCatalogKey: resolvedCatalogCard.catalogKey,
                name: resolvedCatalogCard.name,
                issuer: resolvedCatalogCard.issuer,
                openedDate: normOpenedDate ?? null,
                lastFourDigits: createDigits,
                nickname: normNickname,
                playerLabel: normPlayer,
                annualFeeAmount: resolvedCatalogCard.annualFee,
              },
            ],
            internalAudit
          );
          const { inserted } = await staging.ensureCyclesMaterialized(now, catalog);
          mutated = true;

          const createdCard: CardRecord = created.cards[0];
          targetIds.add(createdCard.id);
          createdById.set(createdCard.id, {
            id: createdCard.id,
            cardCatalogKey: createdCard.cardCatalogKey,
            lastFourDigits: createdCard.lastFourDigits,
            nickname: createdCard.nickname,
            playerLabel: createdCard.playerLabel,
            cyclesMaterialized: inserted,
          });
          wasCreatedHere = true;

          const refreshedState = await staging.loadWalletState(now);
          const refreshedEnriched = enrichCardsWithDisplayNames(refreshedState.cards);
          resolvedCard = refreshedEnriched.find((c) => c.id === createdCard.id) ?? null;
        }
      }

      if (!resolvedCard) {
        continue;
      }

      // 5. Enrich metadata on matched existing card when caller provided new fields
      if (!wasCreatedHere) {
        if (!createdById.has(resolvedCard.id)) {
          matchedIds.add(resolvedCard.id);
        }

        const patch: UpdateCardInput = {};
        let hasPatch = false;

        if (effectiveDigits && effectiveDigits !== resolvedCard.lastFourDigits) {
          const check = validateCardDigits(effectiveDigits, resolvedCard.issuer);
          if (!check.valid) {
            throw new PerksCoreError(
              PerksErrorCode.VALIDATION_ERROR,
              `${resolvedCard.name}: ${check.error ?? 'Invalid lastFourDigits.'}`
            );
          }
          patch.lastFourDigits = effectiveDigits;
          hasPatch = true;
        }
        if (normNickname && normNickname !== resolvedCard.nickname) {
          patch.nickname = normNickname;
          hasPatch = true;
        }
        if (normPlayer && normPlayer !== resolvedCard.playerLabel) {
          patch.playerLabel = normPlayer;
          hasPatch = true;
        }
        if (normOpenedDate && normOpenedDate !== resolvedCard.openedDate) {
          patch.openedDate = normOpenedDate;
          hasPatch = true;
        }

        if (hasPatch) {
          await staging.updateCard(resolvedCard.id, patch, internalAudit);
          if (patch.openedDate !== undefined) {
            await staging.ensureCyclesMaterialized(now, catalog);
          }
          mutated = true;
          targetIds.add(resolvedCard.id);

          const refreshedState = await staging.loadWalletState(now);
          const refreshedEnriched = enrichCardsWithDisplayNames(refreshedState.cards);
          resolvedCard =
            refreshedEnriched.find((c) => c.id === resolvedCard!.id) ?? resolvedCard;
        }
      }

      // 6. Apply benefit tracking modes and usage updates for this card
      if (item.benefits && item.benefits.length > 0) {
        await applyBenefitsForCard(resolvedCard, item.benefits);
      }
    }

    // 7. Optional statement reconciliation (runs after card creation/updates so new cards & IGNORE modes apply!)
    let statementReconciliation: IngestStatementReconciliationSummary | undefined;
    if (hasStatementLines || hasStatementText) {
      let appliedCount = 0;
      let alreadyClaimedCount = 0;
      let totalRecordedAmount = 0;
      let unmatchedCount = 0;
      const unmatchedReasons: ReconcilerUnmatchedReasonsSummary = {
        no_merchant_match: 0,
        outside_cycle: 0,
        no_matching_card: 0,
        already_completed: 0,
      };
      const ambiguousCredits: IngestStatementAmbiguousCredit[] = [];

      const runReconcilePass = async (pass: {
        lines?: StructuredStatementLineInput[];
        text?: string;
      }) => {
        const res = await reconcileStatementLines(staging, catalog, {
          lines: pass.lines,
          text: pass.text,
          mode: 'apply',
          audit: internalAudit,
          now,
        });
        appliedCount += res.summary.appliedCount;
        alreadyClaimedCount += res.summary.alreadyClaimedCount;
        totalRecordedAmount = roundUsd(totalRecordedAmount + res.summary.totalRecordedAmount);
        unmatchedCount += res.unmatchedLines.length;
        if (res.summary.unmatchedReasons) {
          unmatchedReasons.no_merchant_match += res.summary.unmatchedReasons.no_merchant_match;
          unmatchedReasons.outside_cycle += res.summary.unmatchedReasons.outside_cycle;
          unmatchedReasons.no_matching_card += res.summary.unmatchedReasons.no_matching_card;
          unmatchedReasons.already_completed += res.summary.unmatchedReasons.already_completed;
        }
        for (const ambig of res.ambiguousCredits) {
          ambiguousCredits.push({
            postedDate: ambig.line.postedDate,
            description: ambig.line.description,
            amount: ambig.line.amount,
            cardDigitsHint: ambig.line.cardDigitsHint,
            candidates: ambig.candidates.map((cand) => ({
              benefitStatusId: cand.benefitStatusId,
              cardDisplayName: cand.card?.displayName ?? null,
              benefitDescription: cand.benefitDescription,
              remainingAmount: roundUsd(Math.max(0, cand.maxAmount - cand.currentUsedAmount)),
            })),
          });
        }
        if (res.summary.appliedCount > 0) {
          mutated = true;
          for (const appliedRow of res.applied) {
            targetIds.add(appliedRow.benefitStatusId);
          }
        }
      };

      if (hasStatementLines) {
        const normalizedLines: StructuredStatementLineInput[] = input.statementLines!.map(
          (line) => ({
            postedDate: line.postedDate ?? null,
            description: line.description,
            amount: line.amount,
            cardDigitsHint: line.cardDigitsHint ?? null,
            cardMemberHint: line.cardMemberHint ?? null,
            cardProductHint: line.cardProductHint ?? null,
          })
        );
        await runReconcilePass({ lines: normalizedLines });
      }

      if (hasStatementText) {
        await runReconcilePass({ text: input.statementText! });
      }

      statementReconciliation = {
        appliedCount,
        alreadyClaimedCount,
        totalRecordedAmount,
        ambiguousCredits,
        unmatchedCount,
        unmatchedReasons,
      };
    }

    // 8. Compute final display names & compact walletTotals
    const finalState = await staging.loadWalletState(now);
    const finalEnrichedCards = enrichCardsWithDisplayNames(finalState.cards);
    const displayNameById = new Map(finalEnrichedCards.map((c) => [c.id, c.displayName]));

    const cardsCreated: IngestCardCreatedReceipt[] = Array.from(createdById.values()).map((c) => ({
      id: c.id,
      displayName: displayNameById.get(c.id) ?? c.cardCatalogKey,
      cardCatalogKey: c.cardCatalogKey,
      lastFourDigits: c.lastFourDigits,
      nickname: c.nickname,
      playerLabel: c.playerLabel,
      cyclesMaterialized: c.cyclesMaterialized,
    }));

    const cardsMatched: IngestCardMatchedReceipt[] = Array.from(matchedIds)
      .filter((id) => !createdById.has(id))
      .map((id) => ({
        id,
        displayName: displayNameById.get(id) ?? id,
      }));

    const benefitsUpdated: IngestBenefitUpdatedReceipt[] = pendingBenefitsUpdated.map((item) => ({
      benefitStatusId: item.benefitStatusId,
      cardDisplayName: item.cardId
        ? (displayNameById.get(item.cardId) ?? item.fallbackCardDisplayName)
        : item.fallbackCardDisplayName,
      benefitDescription: item.benefitDescription,
      before: item.before,
      after: item.after,
      maxAmount: item.maxAmount,
      cycleEndDate: item.cycleEndDate,
    }));

    const trackingModesUpdated: IngestTrackingModeUpdatedReceipt[] = pendingTrackingUpdated.map(
      (item) => ({
        cardDisplayName: item.cardId
          ? (displayNameById.get(item.cardId) ?? item.fallbackCardDisplayName)
          : item.fallbackCardDisplayName,
        benefitDescription: item.benefitDescription,
        mode: item.mode,
      })
    );

    const summary = await getWalletSummary(staging, catalog, {
      status: 'open',
      expiringWithinDays: 30,
      now,
    });

    const walletTotals: IngestWalletTotals = {
      cardCount: summary.cards.filter((c) => c.lifecycleStatus === CardLifecycleStatus.ACTIVE)
        .length,
      claimedUsd: summary.totals.claimedUsd,
      remainingUsd: summary.totals.remainingUsd,
      annualFeesUsd: summary.totals.annualFeesUsd,
      netRoiUsd: summary.totals.netRoiUsd,
      expiringWithin30DaysCount: summary.expiringQueue.length,
    };

    const summaryParts: string[] = [];
    if (cardsCreated.length > 0) {
      summaryParts.push(`${cardsCreated.length} card${cardsCreated.length === 1 ? '' : 's'} created`);
    }
    if (benefitsUpdated.length > 0) {
      summaryParts.push(
        `${benefitsUpdated.length} benefit${benefitsUpdated.length === 1 ? '' : 's'} updated`
      );
    }
    if (trackingModesUpdated.length > 0) {
      summaryParts.push(
        `${trackingModesUpdated.length} tracking mode${trackingModesUpdated.length === 1 ? '' : 's'} updated`
      );
    }
    if (statementReconciliation && statementReconciliation.appliedCount > 0) {
      summaryParts.push(
        `${statementReconciliation.appliedCount} statement credit${statementReconciliation.appliedCount === 1 ? '' : 's'} reconciled`
      );
    }
    const auditSummary =
      summaryParts.length > 0
        ? `Ingested benefit status: ${summaryParts.join(', ')}`
        : 'Ingested benefit status';

    const receiptBody: IngestReceiptBody = {
      cardsCreated,
      cardsMatched,
      benefitsUpdated,
      trackingModesUpdated,
      ...(statementReconciliation !== undefined ? { statementReconciliation } : {}),
      needsDisambiguation,
      unresolved,
      walletTotals,
    };

    return {
      value: receiptBody,
      mutated,
      summary: auditSummary,
      targetIds: Array.from(targetIds),
    };
  };

  const effectiveIdempotencyKey = input.idempotencyKey ?? audit.idempotencyKey;
  if (!dryRun && effectiveIdempotencyKey && typeof repo.findIdempotentReplay === 'function') {
    const prior = await repo.findIdempotentReplay(audit.toolName, effectiveIdempotencyKey);
    if (prior && prior.replayPayload && typeof prior.replayPayload === 'object') {
      return {
        applied: true,
        replayed: true,
        auditId: prior.auditId,
        revision: prior.revision,
        ...(prior.replayPayload as IngestReceiptBody),
      };
    }
  }

  const batchOpts: RunAtomicBatchOptions = {
    expectedRevision: input.expectedRevision,
    idempotencyKey: effectiveIdempotencyKey,
    dryRun,
    audit,
    now,
    catalog,
  };

  if (!dryRun) {
    await repo.ensureCyclesMaterialized(now, catalog);
  }

  let batchResult: RunAtomicBatchResult<IngestReceiptBody>;
  if (typeof repo.runAtomicBatch === 'function') {
    batchResult = await repo.runAtomicBatch(batchOpts, executor);
  } else {
    // Fallback for custom LedgerRepository implementations without native runAtomicBatch
    const baseDoc = await repo.exportLedgerV2();
    const fallbackRepo = new InMemoryLedgerRepository({
      initialDocument: baseDoc,
      catalog,
      now: () => now,
    });
    batchResult = await fallbackRepo.runAtomicBatch(batchOpts, executor);
    if (!dryRun && batchResult.mutated && !batchResult.replayed) {
      const nextDoc = await fallbackRepo.exportLedgerV2();
      nextDoc.revision = baseDoc.revision;
      const imported = await repo.importLedgerV2(nextDoc, 'replace', undefined, {
        expectedRevision: baseDoc.revision,
        now,
      });
      batchResult = {
        ...batchResult,
        revision: imported.revision,
      };
    }
  }

  return {
    applied: batchResult.replayed ? true : !dryRun && batchResult.mutated,
    replayed: batchResult.replayed,
    auditId: batchResult.auditId,
    revision: batchResult.revision,
    ...batchResult.value,
  };
}
