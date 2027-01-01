// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { isBiltCard } from '../cycles/bilt.js';
import type { CatalogIndex } from '../catalog/catalog-index.js';
import { parseBulkCardInput } from '../cycles/bulk-card-parser.js';
import { validateCardDigits } from '../cycles/cardDisplayUtils.js';
import {
  CardEventTypeSchema,
  CardLifecycleStatusSchema,
  IsoDateSchema,
  type CardRecord,
} from '../repository/ledger-schema.js';
import type {
  AuditMeta,
  CreateCardInput,
  LedgerRepository,
  UpdateCardInput,
} from '../repository/types.js';
import {
  PerksCoreError,
  PerksErrorCode,
  isPerksCoreError,
  type AmbiguousCardCandidate,
} from '../types/index.js';
import { resolveCatalogCardToken } from './selectors.js';

export interface StructuredAddCardItem {
  cardCatalogKey: string;
  openedDate?: string | null;
  biltFirstAnniversary?: string | null;
  biltLegacyElection?: boolean | null;
  lastFourDigits?: string | null;
  nickname?: string | null;
  playerLabel?: string | null;
}

export interface AddCardsServiceInput {
  shorthand?: string;
  cards?: StructuredAddCardItem[];
  nickname?: string | null;
  playerLabel?: string | null;
  openedDate?: string | null;
  biltFirstAnniversary?: string | null;
  biltLegacyElection?: boolean | null;
  lastFourDigits?: string | null;
  audit?: AuditMeta;
  now?: Date;
}

export interface AddCardsServiceResult {
  cards: CardRecord[];
  materializedCycleCount: number;
  auditId: string;
  revision: number;
}

function normalizeClearableString(
  value: string | null | undefined
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function validateOptionalDate(
  value: string | null | undefined,
  field: string
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const parsed = IsoDateSchema.safeParse(value);
  if (!parsed.success) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid ${field} "${value}"; expected YYYY-MM-DD.`
    );
  }
  return parsed.data;
}

function validateRequiredDate(value: string | null | undefined, field: string): string {
  const parsed = IsoDateSchema.safeParse(value);
  if (!parsed.success) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      `Invalid ${field} "${String(value ?? '')}"; expected a required YYYY-MM-DD date.`
    );
  }
  return parsed.data;
}

export async function addCards(
  repo: LedgerRepository,
  catalog: CatalogIndex,
  input: AddCardsServiceInput
): Promise<AddCardsServiceResult> {
  const now = input.now ?? new Date();
  const audit: AuditMeta = input.audit ?? {
    actor: 'agent',
    toolName: 'add_cards',
  };

  const hasShorthand = typeof input.shorthand === 'string' && input.shorthand.trim().length > 0;
  const hasCards = Array.isArray(input.cards) && input.cards.length > 0;

  if (!hasShorthand && !hasCards) {
    throw new PerksCoreError(
      PerksErrorCode.VALIDATION_ERROR,
      'Provide either shorthand (e.g. "plat x2, csr, aspire") or a non-empty cards[] array.'
    );
  }

  const createInputs: CreateCardInput[] = [];
  const sharedNickname = normalizeClearableString(input.nickname) ?? null;

  if (hasShorthand) {
    // Expand bulk list tokens using `parseBulkCardInput` then resolve each distinct token cleanly
    const rawTokens = input
      .shorthand!.split(/[\n,]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const bulkCatalog = catalog.cards.map((c) => ({
      id: c.catalogKey,
      name: c.name,
      issuer: c.issuer,
    }));
    const parsedItems = parseBulkCardInput(rawTokens.join(','), bulkCatalog);

    for (const item of parsedItems) {
      if (item.error && !item.matchedCard && item.candidates.length === 0) {
        if (/Invalid copy count/i.test(item.error)) {
          throw new PerksCoreError(PerksErrorCode.VALIDATION_ERROR, item.error);
        }
      }
      const res = resolveCatalogCardToken(item.input, catalog);
      if (res.kind === 'ambiguous') {
        const candidates: AmbiguousCardCandidate[] = res.candidates.map((c) => ({
          id: c.catalogKey,
          cardCatalogKey: c.catalogKey,
          displayName: c.name,
          nickname: null,
          lastFourDigits: null,
          playerLabel: null,
        }));
        throw new PerksCoreError(
          PerksErrorCode.AMBIGUOUS_CARD,
          `Could not unambiguously match card "${item.input}". Pick a catalog card from candidates.`,
          { candidates }
        );
      }
      if (res.kind === 'unresolved') {
        throw new PerksCoreError(
          res.error && /Invalid copy count/i.test(res.error)
            ? PerksErrorCode.VALIDATION_ERROR
            : PerksErrorCode.NOT_FOUND,
          res.error ??
            `No catalog card matched "${item.input}". Call list_catalog to inspect supported cards.`
        );
      }
    }

    const sharedOpened = validateOptionalDate(input.openedDate, 'openedDate') ?? null;
    for (const item of parsedItems) {
      const catalogCard = catalog.getCardByKey(item.matchedCard!.id);
      if (!catalogCard) {
        throw new PerksCoreError(
          PerksErrorCode.NOT_FOUND,
          `Unknown catalog card key: ${item.matchedCard!.id}`
        );
      }
      const digits = parsedItems.length === 1 ? (input.lastFourDigits ?? null) : null;
      if (digits) {
        const check = validateCardDigits(digits, catalogCard.issuer);
        if (!check.valid) {
          throw new PerksCoreError(
            PerksErrorCode.VALIDATION_ERROR,
            check.error ?? 'Invalid card lastFourDigits.'
          );
        }
      }
      createInputs.push({
        cardCatalogKey: catalogCard.catalogKey,
        name: catalogCard.name,
        issuer: catalogCard.issuer,
        openedDate: sharedOpened,
        biltFirstAnniversary: validateOptionalDate(input.biltFirstAnniversary, 'biltFirstAnniversary'),
        biltLegacyElection: input.biltLegacyElection,
        lastFourDigits: digits,
        nickname: sharedNickname,
        playerLabel: input.playerLabel ?? null,
        annualFeeAmount: catalogCard.annualFee,
      });
    }
  }

  if (hasCards) {
    for (const item of input.cards!) {
      const catalogCard = catalog.getCardByKey(item.cardCatalogKey);
      if (!catalogCard) {
        throw new PerksCoreError(
          PerksErrorCode.NOT_FOUND,
          `Unknown cardCatalogKey: ${item.cardCatalogKey}. Call list_catalog to inspect supported keys.`
        );
      }
      const openedDate = validateOptionalDate(item.openedDate, 'openedDate') ?? null;
      const digits = item.lastFourDigits?.trim() || null;
      if (digits) {
        const check = validateCardDigits(digits, catalogCard.issuer);
        if (!check.valid) {
          throw new PerksCoreError(
            PerksErrorCode.VALIDATION_ERROR,
            `${catalogCard.name}: ${check.error ?? 'Invalid card lastFourDigits.'}`
          );
        }
      }
      createInputs.push({
        cardCatalogKey: catalogCard.catalogKey,
        name: catalogCard.name,
        issuer: catalogCard.issuer,
        openedDate,
        biltFirstAnniversary: validateOptionalDate(item.biltFirstAnniversary, 'biltFirstAnniversary'),
        biltLegacyElection: item.biltLegacyElection,
        lastFourDigits: digits,
        nickname: normalizeClearableString(item.nickname) ?? sharedNickname,
        playerLabel: item.playerLabel ?? input.playerLabel ?? null,
        annualFeeAmount: catalogCard.annualFee,
      });
    }
  }

  if (createInputs.some(item => (item.biltFirstAnniversary || item.biltLegacyElection != null) && !isBiltCard(item.cardCatalogKey))) {
    throw new PerksCoreError(PerksErrorCode.VALIDATION_ERROR, 'Bilt terms require an Obsidian or Palladium card.');
  }
  const created = await repo.createCards(createInputs, audit, { now });
  const { inserted } = await repo.ensureCyclesMaterialized(now, catalog);

  return {
    cards: created.cards,
    materializedCycleCount: inserted,
    auditId: created.auditId,
    revision: created.revision,
  };
}

export interface UpdateCardServiceInput extends UpdateCardInput {
  expectedRevision?: number;
  cardId: string;
  audit?: AuditMeta;
  now?: Date;
}

export async function updateCard(
  repo: LedgerRepository,
  catalog: CatalogIndex,
  input: UpdateCardServiceInput
): Promise<{ card: CardRecord; auditId: string; revision: number }> {
  const now = input.now ?? new Date();
  const audit: AuditMeta = input.audit ?? {
    actor: 'agent',
    toolName: 'update_card',
  };

  const state = await repo.loadWalletState(now);
  const existing = state.cards.find((c) => c.id === input.cardId);
  if (!existing) {
    throw new PerksCoreError(PerksErrorCode.NOT_FOUND, `Card not found: ${input.cardId}`);
  }

  if (
    input.lastFourDigits !== undefined &&
    input.lastFourDigits !== null &&
    input.lastFourDigits.trim()
  ) {
    const check = validateCardDigits(input.lastFourDigits, existing.issuer);
    if (!check.valid) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        check.error ?? 'Invalid lastFourDigits.'
      );
    }
  }

  if ((input.biltFirstAnniversary !== undefined || input.biltLegacyElection !== undefined) && !isBiltCard(existing.cardCatalogKey)) {
    throw new PerksCoreError(PerksErrorCode.VALIDATION_ERROR, 'Bilt terms require an Obsidian or Palladium card.');
  }

  // H6: Validate annualFeeAmount, lifecycleStatus, and appendEvent.eventType upfront.
  if (input.annualFeeAmount !== undefined && input.annualFeeAmount !== null) {
    if (
      typeof input.annualFeeAmount !== 'number' ||
      !Number.isFinite(input.annualFeeAmount) ||
      input.annualFeeAmount < 0
    ) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        'annualFeeAmount must be null or a finite number >= 0.'
      );
    }
  }

  if (input.lifecycleStatus !== undefined) {
    const parsedStatus = CardLifecycleStatusSchema.safeParse(input.lifecycleStatus);
    if (!parsedStatus.success) {
      throw new PerksCoreError(
        PerksErrorCode.VALIDATION_ERROR,
        `Invalid lifecycleStatus "${String(input.lifecycleStatus)}"; expected ACTIVE, CLOSED, or PRODUCT_CHANGED.`
      );
    }
  }

  const patch: UpdateCardInput = {
    ...(input.biltFirstAnniversary !== undefined
      ? { biltFirstAnniversary: validateOptionalDate(input.biltFirstAnniversary, 'biltFirstAnniversary') } : {}),
    ...(input.biltLegacyElection !== undefined ? { biltLegacyElection: input.biltLegacyElection } : {}),
    ...(input.nickname !== undefined ? { nickname: normalizeClearableString(input.nickname) } : {}),
    ...(input.playerLabel !== undefined
      ? { playerLabel: normalizeClearableString(input.playerLabel) }
      : {}),
    ...(input.lastFourDigits !== undefined
      ? { lastFourDigits: normalizeClearableString(input.lastFourDigits) }
      : {}),
    ...(input.openedDate !== undefined
      ? { openedDate: validateOptionalDate(input.openedDate, 'openedDate') }
      : {}),
    ...(input.lifecycleStatus !== undefined ? { lifecycleStatus: input.lifecycleStatus } : {}),
    ...(input.closedDate !== undefined
      ? { closedDate: validateOptionalDate(input.closedDate, 'closedDate') }
      : {}),
    ...(input.annualFeeAmount !== undefined ? { annualFeeAmount: input.annualFeeAmount } : {}),
    ...(input.annualFeeDueDate !== undefined
      ? { annualFeeDueDate: validateOptionalDate(input.annualFeeDueDate, 'annualFeeDueDate') }
      : {}),
    ...(input.signupBonusDeadline !== undefined
      ? {
          signupBonusDeadline: validateOptionalDate(
            input.signupBonusDeadline,
            'signupBonusDeadline'
          ),
        }
      : {}),
    ...(input.spendDeadline !== undefined
      ? { spendDeadline: validateOptionalDate(input.spendDeadline, 'spendDeadline') }
      : {}),
    ...(input.productChangedFrom !== undefined
      ? { productChangedFrom: normalizeClearableString(input.productChangedFrom) }
      : {}),
    ...(input.productChangedTo !== undefined
      ? { productChangedTo: normalizeClearableString(input.productChangedTo) }
      : {}),
    ...(input.lifecycleNotes !== undefined
      ? { lifecycleNotes: normalizeClearableString(input.lifecycleNotes) }
      : {}),
    ...(input.appendEvent !== undefined
      ? (() => {
          const parsedEventType = CardEventTypeSchema.safeParse(input.appendEvent.eventType);
          if (!parsedEventType.success) {
            throw new PerksCoreError(
              PerksErrorCode.VALIDATION_ERROR,
              `Invalid appendEvent.eventType "${String(input.appendEvent.eventType)}".`
            );
          }
          const eventDescription = input.appendEvent.description?.trim() ?? '';
          if (!eventDescription) {
            throw new PerksCoreError(
              PerksErrorCode.VALIDATION_ERROR,
              'appendEvent.description must be a non-empty string.'
            );
          }
          return {
            appendEvent: {
              ...input.appendEvent,
              eventType: parsedEventType.data,
              eventDate: validateRequiredDate(input.appendEvent.eventDate, 'appendEvent.eventDate'),
              description: eventDescription,
            },
          };
        })()
      : {}),
  };

  const write = (expectedRevision: number) =>
    repo.updateCard(input.cardId, patch, audit, { now, catalog, expectedRevision });
  let result: Awaited<ReturnType<typeof write>>;
  try {
    result = await write(input.expectedRevision ?? state.revision);
  } catch (error) {
    // Parallel edits to other cards can race on the wallet CAS. Never relax an
    // explicit revision, replay a timeline append, or rebase over a card change.
    if (!isPerksCoreError(error) || error.code !== PerksErrorCode.CONFLICT_REVISION ||
        input.expectedRevision !== undefined || patch.appendEvent || error.expectedRevision === undefined) {
      throw error;
    }
    const fresh = await repo.loadWalletState(now);
    const current = fresh.cards.find((card) => card.id === input.cardId);
    if (!current || JSON.stringify(current) !== JSON.stringify(existing)) throw error;
    result = await write(fresh.revision);
  }
  if (input.openedDate !== undefined || input.lifecycleStatus !== undefined ||
      input.biltFirstAnniversary !== undefined || input.biltLegacyElection !== undefined) {
    await repo.ensureCyclesMaterialized(now, catalog);
  }
  return result;
}

export async function deleteCard(
  repo: LedgerRepository,
  input: { cardId: string; audit?: AuditMeta; now?: Date }
): Promise<{ deletedCardId: string; auditId: string; revision: number }> {
  const audit: AuditMeta = input.audit ?? {
    actor: 'agent',
    toolName: 'delete_card',
  };
  return repo.deleteCard(input.cardId, audit, { now: input.now });
}
