// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import {
  getDefaultCatalogIndex,
  type CatalogIndex,
} from '../catalog/catalog-index.js';
import { SPEND_CATEGORIES } from '../catalog/earn-rates.js';
import {
  BenefitCycleAlignmentSchema,
  BenefitFrequencySchema,
  BenefitTrackingModeSchema,
  CardEventTypeSchema,
  CardLifecycleStatusSchema,
  type AuditActor,
} from '../repository/ledger-schema.js';
import type { AuditMeta, LedgerRepository } from '../repository/types.js';
import { undoOrListAuditEntries } from '../services/audit-service.js';
import {
  batchSetBenefitUsage,
  manageCustomBenefit,
  setBenefitUsage,
} from '../services/benefit-service.js';
import { addCards, deleteCard, updateCard } from '../services/card-service.js';
import { exportExpiringIcs } from '../services/ics-service.js';
import {
  ingestBenefitStatus,
  IngestBenefitStatusInputShape,
} from '../services/ingest-service.js';
import {
  AgentIssueInputShape,
  reportAgentIssue,
  type SubmitAgentIssueFn,
} from '../services/issue-service.js';
import { reconcileStatementLines } from '../services/reconcile-service.js';
import { recommendBestCard } from '../services/recommend-service.js';
import { setTrackingMode } from '../services/tracking-service.js';
import { getWalletSummary } from '../services/wallet-summary-service.js';
import {
  isPerksCoreError,
  PerksErrorCode,
  type PerksErrorPayload,
} from '../types/index.js';
import {
  PERKS_REMINDER_ATTRIBUTION,
  PERKS_REMINDER_LICENSE,
  PERKS_REMINDER_SERVER_INFO,
} from './server-info.js';

export const PERKS_TOOL_NAMES = [
  'list_catalog',
  'get_benefit_guide',
  'get_wallet_summary',
  'add_cards',
  'update_card',
  'delete_card',
  'set_benefit_usage',
  'batch_set_benefit_usage',
  'set_tracking_mode',
  'manage_custom_benefit',
  'reconcile_statement_lines',
  'export_expiring_ics',
  'undo_audit_entry',
  'ingest_benefit_status',
  'recommend_best_card',
  'report_issue',
] as const;

export type PerksToolName = (typeof PERKS_TOOL_NAMES)[number];

export interface ToolCallMetricEvent {
  toolName: PerksToolName;
  ok: boolean;
  errorCode?: string;
  durationMs: number;
  actor: AuditActor;
  clientName?: string;
  /** Strictly non-PII scalar counts for operational feedback loops. */
  summary?: Record<string, number | boolean | string>;
}

export interface RegisterPerksToolsDeps {
  repo: LedgerRepository;
  catalog?: CatalogIndex;
  getCatalog?: () => CatalogIndex;
  now?: () => Date;
  actor?: AuditActor;
  clientName?: string;
  /** Optional non-blocking hook invoked after every tool execution for host telemetry. */
  onToolCall?: (event: ToolCallMetricEvent) => void | Promise<void>;
  /** Optional handler that persists or forwards validated user-reported issues. */
  submitIssue?: SubmitAgentIssueFn;
  /**
   * Public site origin (e.g. `https://www.perks-reminder.com`). When set, `get_wallet_summary`
   * appends one utility line linking to the login-free `/checkup/<cards>` tracker and calendar feed.
   */
  trackerBaseUrl?: string;
}

const MAX_TRACKER_CARDS = 12;

/** Builds the single utility line appended to wallet summaries; null when the wallet has no cards. */
export function buildTrackerLine(baseUrl: string, cardCatalogKeys: readonly string[]): string | null {
  const slugs = [
    ...new Set(cardCatalogKeys.map((key) => key.replace(/^card:/, '').toLowerCase())),
  ].slice(0, MAX_TRACKER_CARDS);
  if (slugs.length === 0) return null;
  return `Visual tracker & live monthly/quarterly credit-refresh calendar reminders (2027 and beyond): ${baseUrl.replace(/\/+$/, '')}/checkup/${slugs.join('~')}`;
}

function okResult(payload: unknown): CallToolResult {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload),
      },
    ],
  };
}

function toErrorPayload(error: unknown): PerksErrorPayload {
  if (isPerksCoreError(error)) {
    return error.toPayload();
  }
  if (error instanceof z.ZodError) {
    return {
      code: PerksErrorCode.VALIDATION_ERROR,
      message: error.issues[0]?.message ?? 'Invalid tool arguments.',
      details: { issues: error.issues },
    };
  }
  return {
    code: PerksErrorCode.VALIDATION_ERROR,
    message: error instanceof Error ? error.message : String(error),
  };
}

function errorResult(payload: PerksErrorPayload): CallToolResult {
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify({ error: payload }),
      },
    ],
  };
}

/**
 * Strictly sanitizes a free-text query or unresolved token for non-PII operational telemetry.
 * Strips email addresses, dollar amounts, formatted multi-digit sequences (phones/SSNs/card numbers),
 * 4+ consecutive digit sequences (card last-4/5 digits, account numbers, years), and punctuation
 * outside `[a-z0-9 &+-]`, collapses whitespace, and caps at 40 chars.
 * Returns `null` if empty, shorter than 2 chars, or containing no ASCII letters.
 */
export function sanitizeMetricToken(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/\S+@\S+/g, ' ')
    .replace(/[+-]?\$\s*\d[\d,]*(?:\.\d+)?/g, ' ')
    .replace(/\b\d[\d,]*\.\d{2}\b/g, ' ')
    .replace(/(?<![a-z0-9])\d{2,}(?:[-.\s]\d{2,})+(?![a-z0-9])/g, (match) =>
      match.replace(/\D/g, '').length >= 4 ? ' ' : match
    )
    .replace(/\d{4,}/g, ' ')
    .replace(/[^a-z0-9 &+-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40)
    .trim();

  if (cleaned.length < 2 || !/[a-z]/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function extractUnmatchedReasonCounts(
  unmatchedReasons: unknown,
): Record<string, number> {
  if (!unmatchedReasons || typeof unmatchedReasons !== 'object') return {};
  const reasons = unmatchedReasons as Record<string, unknown>;
  return {
    ...(typeof reasons.no_merchant_match === 'number'
      ? { unmatchedNoMerchant: reasons.no_merchant_match }
      : {}),
    ...(typeof reasons.outside_cycle === 'number'
      ? { unmatchedOutsideCycle: reasons.outside_cycle }
      : {}),
    ...(typeof reasons.no_matching_card === 'number'
      ? { unmatchedNoCard: reasons.no_matching_card }
      : {}),
    ...(typeof reasons.already_completed === 'number'
      ? { unmatchedAlreadyCompleted: reasons.already_completed }
      : {}),
  };
}

function extractToolMetricSummary(
  toolName: PerksToolName,
  data: unknown,
  toolArgs?: Record<string, unknown>,
): Record<string, number | boolean | string> | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const rec = data as Record<string, unknown>;
  switch (toolName) {
    case 'list_catalog': {
      if (typeof rec.totalMatches !== 'number') return undefined;
      const out: Record<string, number | boolean | string> = {
        totalMatches: rec.totalMatches,
      };
      if (rec.totalMatches === 0 && toolArgs) {
        const rawQuery =
          (typeof toolArgs.query === 'string' && toolArgs.query.trim()) ||
          (typeof toolArgs.cardCatalogKey === 'string' && toolArgs.cardCatalogKey.trim()) ||
          (typeof toolArgs.issuer === 'string' && toolArgs.issuer.trim()) ||
          '';
        const sanitized = rawQuery ? sanitizeMetricToken(rawQuery) : null;
        if (sanitized) {
          out.zeroMatchQuery = sanitized;
        }
      }
      return out;
    }
    case 'get_benefit_guide':
      return Array.isArray(rec.guides) ? { guidesReturned: rec.guides.length } : undefined;
    case 'recommend_best_card': {
      const resolved = rec.resolved as Record<string, unknown> | undefined;
      return {
        ...(typeof resolved?.category === 'string' ? { category: resolved.category } : {}),
        ...(typeof resolved?.valuationMode === 'string'
          ? { valuationMode: resolved.valuationMode }
          : {}),
        ...(typeof resolved?.isForeignTransaction === 'boolean'
          ? { isForeign: resolved.isForeignTransaction }
          : {}),
        hasBestCard: Boolean(rec.bestCard),
        ...(Array.isArray(rec.activePerkAlerts)
          ? { activePerkAlertCount: rec.activePerkAlerts.length }
          : {}),
        ...(Array.isArray(rec.excludedCards)
          ? { excludedCardCount: rec.excludedCards.length }
          : {}),
      };
    }
    case 'get_wallet_summary': {
      const cards = Array.isArray(rec.cards) ? rec.cards.length : undefined;
      const expiring = Array.isArray(rec.expiringQueue) ? rec.expiringQueue.length : undefined;
      return {
        ...(cards !== undefined ? { cardCount: cards } : {}),
        ...(expiring !== undefined ? { expiringCount: expiring } : {}),
        ...(typeof rec.isEmpty === 'boolean' ? { isEmpty: rec.isEmpty } : {}),
      };
    }
    case 'add_cards':
      return {
        ...(Array.isArray(rec.cards) ? { addedCount: rec.cards.length } : {}),
        ...(typeof rec.materializedCycleCount === 'number'
          ? { materializedCycles: rec.materializedCycleCount }
          : {}),
      };
    case 'reconcile_statement_lines': {
      const summary = rec.summary as Record<string, unknown> | undefined;
      const alreadyClaimed = Array.isArray(rec.alreadyClaimedBenefits)
        ? rec.alreadyClaimedBenefits.length
        : 0;
      const skippedIdempotent =
        typeof summary?.skippedIdempotentCount === 'number' ? summary.skippedIdempotentCount : 0;
      return {
        ...(typeof rec.mode === 'string' ? { mode: rec.mode } : {}),
        ...(typeof summary?.appliedCount === 'number' ? { appliedCount: summary.appliedCount } : {}),
        duplicateCount: alreadyClaimed + skippedIdempotent,
        ...(Array.isArray(rec.ambiguousCredits)
          ? { ambiguousCount: rec.ambiguousCredits.length }
          : {}),
        ...(Array.isArray(rec.unmatchedLines)
          ? { unmatchedCount: rec.unmatchedLines.length }
          : {}),
        ...extractUnmatchedReasonCounts(summary?.unmatchedReasons),
      };
    }
    case 'ingest_benefit_status': {
      const stmt = rec.statementReconciliation as Record<string, unknown> | undefined;
      const unresolvedItems = Array.isArray(rec.unresolved) ? rec.unresolved : undefined;
      let unresolvedCards = 0;
      let unresolvedBenefits = 0;
      const unresolvedTokens: string[] = [];
      const seenTokens = new Set<string>();
      if (unresolvedItems) {
        for (const item of unresolvedItems) {
          if (item && typeof item === 'object') {
            const itemRec = item as Record<string, unknown>;
            const kind = itemRec.kind;
            if (kind === 'card') unresolvedCards += 1;
            else if (kind === 'benefit') unresolvedBenefits += 1;
            if (unresolvedTokens.length < 5 && typeof itemRec.query === 'string') {
              const token = sanitizeMetricToken(itemRec.query);
              if (token && !seenTokens.has(token)) {
                const candidate =
                  unresolvedTokens.length === 0
                    ? token
                    : `${unresolvedTokens.join(',')},${token}`;
                if (candidate.length <= 160) {
                  seenTokens.add(token);
                  unresolvedTokens.push(token);
                }
              }
            }
          }
        }
      }
      const unresolvedSample =
        unresolvedTokens.length > 0 ? unresolvedTokens.join(',') : undefined;
      return {
        ...(typeof rec.applied === 'boolean' ? { applied: rec.applied } : {}),
        ...(Array.isArray(rec.cardsCreated) ? { cardsCreated: rec.cardsCreated.length } : {}),
        ...(Array.isArray(rec.benefitsUpdated)
          ? { statusesUpdated: rec.benefitsUpdated.length }
          : {}),
        ...(Array.isArray(rec.trackingModesUpdated)
          ? { trackingModesSet: rec.trackingModesUpdated.length }
          : {}),
        ...(Array.isArray(rec.needsDisambiguation)
          ? { disambiguationCount: rec.needsDisambiguation.length }
          : {}),
        ...(unresolvedItems
          ? {
              unresolvedCount: unresolvedItems.length,
              unresolvedCards,
              unresolvedBenefits,
              ...(unresolvedSample ? { unresolvedSample } : {}),
            }
          : {}),
        ...(typeof stmt?.appliedCount === 'number' ? { reconciledApplied: stmt.appliedCount } : {}),
        ...(typeof stmt?.unmatchedCount === 'number'
          ? { unmatchedCount: stmt.unmatchedCount }
          : {}),
        ...(typeof stmt?.unmatchedCount === 'number' && stmt.unmatchedCount > 0
          ? extractUnmatchedReasonCounts(stmt.unmatchedReasons)
          : {}),
        ...(Array.isArray(stmt?.ambiguousCredits)
          ? { ambiguousCount: stmt.ambiguousCredits.length }
          : {}),
      };
    }
    case 'export_expiring_ics':
      return typeof rec.eventCount === 'number' ? { eventCount: rec.eventCount } : undefined;
    case 'batch_set_benefit_usage':
      return Array.isArray(rec.updated) ? { updatedCount: rec.updated.length } : undefined;
    case 'report_issue':
      return typeof rec.category === 'string' ? { category: rec.category } : undefined;
    default:
      return undefined;
  }
}

const READ_ONLY_ANNOTATIONS: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const benefitUsageItemShape = {
  benefitStatusId: z.string().min(1).optional().describe('Exact materialized benefit status ID.'),
  cardId: z.string().min(1).optional().describe('Exact wallet card ID.'),
  cardQuery: z
    .string()
    .optional()
    .describe('Natural card selector (e.g. "plat", "Amex Platinum", "csr").'),
  benefitCatalogKey: z.string().optional().describe('Immutable catalog benefit key (benefit:...).'),
  benefitQuery: z
    .string()
    .optional()
    .describe('Natural benefit selector (e.g. "Uber Cash", "Saks", "Resy").'),
  occurrenceIndex: z
    .number()
    .int()
    .min(0)
    .max(11)
    .optional()
    .describe('Optional 0-based occurrence index when a benefit has multiple slots per cycle.'),
  customBenefitId: z.string().optional().describe('Custom benefit ID.'),
  playerLabel: z.string().optional().describe('Household player label (e.g. "P1", "P2").'),
  lastFourDigits: z.string().optional().describe('Card last 4 (or 5 for Amex) digits.'),
  usedAmount: z
    .number()
    .finite()
    .min(0)
    .optional()
    .describe('Preferred absolute USD amount used in this cycle.'),
  markComplete: z.boolean().optional().describe('Mark this benefit cycle fully used.'),
  markUnused: z.boolean().optional().describe('Reset this benefit cycle back to $0 unused.'),
  markNotUsable: z
    .boolean()
    .optional()
    .describe('Mark this benefit cycle as not usable for this cycle only.'),
  addAmount: z
    .number()
    .finite()
    .min(0.01)
    .optional()
    .describe('Relative positive USD increment to add (prefer absolute usedAmount when possible).'),
};

const benefitUsageItemSchema = z.object(benefitUsageItemShape);

const structuredStatementLineSchema = z.object({
  postedDate: z
    .string()
    .optional()
    .describe('Optional UTC posting date in YYYY-MM-DD format; omit if undated.'),
  description: z.string().min(1).describe('Statement credit description.'),
  amount: z
    .number()
    .finite()
    .min(0.01)
    .describe('Positive USD amount of the statement credit (e.g. 50 for a -$50 credit).'),
  cardDigitsHint: z.string().optional().describe('Optional card last 4 or 5 digits.'),
  cardMemberHint: z.string().optional().describe('Optional cardholder / member name.'),
  cardProductHint: z.string().optional().describe('Optional card product name.'),
});

/**
 * Registers all 16 Perks Reminder MCP tools on an `McpServer` instance.
 * Shared identically by Perks Reminder Local (stdio) and Perks Reminder Web (Streamable HTTP).
 */
export function registerPerksTools(server: McpServer, deps: RegisterPerksToolsDeps): void {
  const getCatalog = deps.getCatalog ?? (() => deps.catalog ?? getDefaultCatalogIndex());
  const getNow = deps.now ?? (() => new Date());
  const defaultActor: AuditActor = deps.actor ?? 'agent';

  const makeAudit = (toolName: PerksToolName, idempotencyKey?: string): AuditMeta => ({
    actor: defaultActor,
    ...(deps.clientName ? { clientName: deps.clientName } : {}),
    toolName,
    ...(idempotencyKey ? { idempotencyKey } : {}),
  });

  const emitToolMetric = (event: ToolCallMetricEvent): void => {
    if (!deps.onToolCall) return;
    try {
      const maybePromise = deps.onToolCall(event);
      if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
        (maybePromise as Promise<void>).catch(() => {
          // Telemetry callbacks must never break tool execution.
        });
      }
    } catch {
      // Telemetry callbacks must never break tool execution.
    }
  };

  const runTool = async (
    toolName: PerksToolName,
    fn: () => Promise<unknown>,
    toolArgs?: Record<string, unknown>,
  ): Promise<CallToolResult> => {
    const startedAt = Date.now();
    try {
      const data = await fn();
      const summary = extractToolMetricSummary(toolName, data, toolArgs);
      emitToolMetric({
        toolName,
        ok: true,
        durationMs: Math.max(0, Date.now() - startedAt),
        actor: defaultActor,
        ...(deps.clientName ? { clientName: deps.clientName } : {}),
        ...(summary && Object.keys(summary).length > 0 ? { summary } : {}),
      });
      return okResult(data);
    } catch (error) {
      const payload = toErrorPayload(error);
      emitToolMetric({
        toolName,
        ok: false,
        errorCode: payload.code,
        durationMs: Math.max(0, Date.now() - startedAt),
        actor: defaultActor,
        ...(deps.clientName ? { clientName: deps.clientName } : {}),
      });
      return errorResult(payload);
    }
  };

  // 1. list_catalog
  server.registerTool(
    'list_catalog',
    {
      title: 'List Card Catalog',
      description:
        'Browse or search the canonical credit card catalog by query (supports shorthands like "VX", "BoA PRE", "Amex Biz Plat", "CIP", "USB AR"), issuer, or cardCatalogKey, including benefits and lifecycle metadata (lastVerifiedAt, sunsetAfter, upcomingChanges). When mapping a multi-card wallet, call list_catalog ONCE with no arguments (or pass natural names/shorthands directly to ingest_benefit_status / add_cards) instead of firing sequential per-card lookups.',
      inputSchema: {
        query: z.string().optional().describe('Free-text search across card names, issuers, and perks.'),
        issuer: z.string().optional().describe('Filter by issuer (e.g. "American Express", "Chase", "Citi").'),
        cardCatalogKey: z
          .string()
          .optional()
          .describe('Exact immutable card catalog key (e.g. "card:american-express-platinum-card").'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      runTool(
        'list_catalog',
        async () => {
          const catalog = getCatalog();
          const cards = catalog.listCards({
            query: args.query,
            issuer: args.issuer,
            cardCatalogKey: args.cardCatalogKey,
          });
          return {
            catalogVersion: catalog.version,
            license: PERKS_REMINDER_LICENSE,
            attribution: PERKS_REMINDER_ATTRIBUTION,
            totalMatches: cards.length,
            cards: cards.map((card) => ({
              cardCatalogKey: card.catalogKey,
              name: card.name,
              issuer: card.issuer,
              annualFee: card.annualFee,
              ...(card.issuerSourceUrl ? { issuerSourceUrl: card.issuerSourceUrl } : {}),
              ...(card.lastVerifiedAt ? { lastVerifiedAt: card.lastVerifiedAt } : {}),
              ...(card.effectiveFrom ? { effectiveFrom: card.effectiveFrom } : {}),
              ...(card.sunsetAfter ? { sunsetAfter: card.sunsetAfter } : {}),
              ...(card.upcomingChanges ? { upcomingChanges: card.upcomingChanges } : {}),
              ...(card.openDrift ? { openDrift: card.openDrift } : {}),
              ...(card.closedToNewApplicants
                ? { closedToNewApplicants: card.closedToNewApplicants }
                : {}),
              benefits: card.benefits.map((b) => ({
                benefitCatalogKey: b.catalogKey,
                description: b.description,
                category: b.category,
                maxAmount: b.maxAmount,
                frequency: b.frequency,
                cycleAlignment: b.cycleAlignment ?? 'CARD_ANNIVERSARY',
                ...(b.fixedCycleStartMonth !== undefined
                  ? { fixedCycleStartMonth: b.fixedCycleStartMonth }
                  : {}),
                ...(b.fixedCycleDurationMonths !== undefined
                  ? { fixedCycleDurationMonths: b.fixedCycleDurationMonths }
                  : {}),
                ...(b.occurrencesInCycle !== undefined
                  ? { occurrencesInCycle: b.occurrencesInCycle }
                  : {}),
                ...(b.lastVerifiedAt ? { lastVerifiedAt: b.lastVerifiedAt } : {}),
                ...(b.effectiveFrom ? { effectiveFrom: b.effectiveFrom } : {}),
                ...(b.sunsetAfter ? { sunsetAfter: b.sunsetAfter } : {}),
                ...(b.sunsetScope ? { sunsetScope: b.sunsetScope } : {}),
                ...(b.balanceExpiry ? { balanceExpiry: b.balanceExpiry } : {}),
                ...(b.cycleRuleLabel ? { cycleRuleLabel: b.cycleRuleLabel } : {}),
                ...(b.upcomingChanges ? { upcomingChanges: b.upcomingChanges } : {}),
                ...(b.openDrift ? { openDrift: b.openDrift } : {}),
              })),
            })),
          };
        },
        args,
      )
  );

  // 2. get_benefit_guide
  server.registerTool(
    'get_benefit_guide',
    {
      title: 'Get Benefit Usage Guide',
      description:
        'Fetch actionable usage instructions, enrollment/trigger steps, posting lag notes, failure modes, and tips for a credit or perk.',
      inputSchema: {
        benefitCatalogKey: z
          .string()
          .optional()
          .describe('Immutable catalog benefit key (benefit:...).'),
        query: z
          .string()
          .optional()
          .describe('Search query for a benefit or usage guide (e.g. "Saks", "Resy", "FHR").'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      runTool('get_benefit_guide', async () => {
        const matches = getCatalog().findUsageGuides({
          benefitCatalogKey: args.benefitCatalogKey,
          query: args.query,
        });
        if (matches.length === 0) {
          return {
            license: PERKS_REMINDER_LICENSE,
            attribution: PERKS_REMINDER_ATTRIBUTION,
            guides: [],
            message: 'No usage guide matched your query. Call list_catalog to inspect benefit keys.',
          };
        }
        return {
          license: PERKS_REMINDER_LICENSE,
          attribution: PERKS_REMINDER_ATTRIBUTION,
          guides: matches.map((m) => ({
            slug: m.usageWay.slug,
            title: m.usageWay.title,
            category: m.usageWay.category,
            description: m.usageWay.description,
            content: m.usageWay.content,
            tips: [...m.usageWay.tips],
            matchedBenefits: m.matchedBenefits,
          })),
        };
      })
  );

  // 3. get_wallet_summary
  server.registerTool(
    'get_wallet_summary',
    {
      title: 'Get Wallet Summary',
      description:
        'Read materialized current-cycle benefits, claimed vs remaining USD, annual-fee ROI, and expiring credits. Returns guided onboarding examples when the wallet is empty.',
      inputSchema: {
        playerLabel: z.string().optional().describe('Filter by household player (e.g. "P1", "P2").'),
        cardId: z.string().optional().describe('Filter to a single physical card ID.'),
        status: z
          .enum(['open', 'completed', 'ignored', 'all'])
          .optional()
          .default('open')
          .describe('Which active benefit statuses to return (default "open").'),
        expiringWithinDays: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe('Filter open credits expiring within this many UTC days (e.g. 7, 14, 30).'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) => {
      let summary: Awaited<ReturnType<typeof getWalletSummary>> | undefined;
      const result = await runTool('get_wallet_summary', async () => {
        summary = await getWalletSummary(deps.repo, getCatalog(), {
          playerLabel: args.playerLabel,
          cardId: args.cardId,
          status: args.status,
          expiringWithinDays: args.expiringWithinDays,
          now: getNow(),
        });
        return summary;
      });
      const trackerLine =
        deps.trackerBaseUrl && summary
          ? buildTrackerLine(
              deps.trackerBaseUrl,
              summary.cards.map((card) => card.cardCatalogKey),
            )
          : null;
      if (trackerLine) result.content.push({ type: 'text', text: trackerLine });
      return result;
    }
  );

  // 4. add_cards
  server.registerTool(
    'add_cards',
    {
      title: 'Add Credit Cards',
      description:
        'Add one or more physical credit cards via shorthand (e.g. "plat x2, csr, aspire") or structured cards[] and immediately materialize active benefit cycles.',
      inputSchema: {
        shorthand: z
          .string()
          .optional()
          .describe('Comma/newline list with optional xN/*N counts (e.g. "plat x2, csr, aspire").'),
        cards: z
          .array(
            z.object({
              cardCatalogKey: z.string().min(1).describe('Immutable catalog key (card:...).'),
              openedDate: z.string().optional().describe('Card opened date (YYYY-MM-DD).'),
              biltFirstAnniversary: z.string().optional().describe('First Bilt billing anniversary from the issuer, YYYY-MM-DD.'),
              biltLegacyElection: z.enum(['legacy', 'automatic', 'unconfirmed']).optional().describe('Bilt holder’s confirmed election. Omit if unknown.'),
              lastFourDigits: z.string().optional().describe('Last 4 digits (or 5 for Amex).'),
              nickname: z.string().optional().describe('Optional card nickname.'),
              playerLabel: z.string().optional().describe('Household player label (e.g. "P1", "P2").'),
            })
          )
          .optional()
          .describe('Structured cards array with optional metadata.'),
        playerLabel: z
          .string()
          .optional()
          .describe('Optional default playerLabel applied when using shorthand.'),
        nickname: z
          .string()
          .optional()
          .describe('Optional default nickname applied when adding card(s).'),
        openedDate: z
          .string()
          .optional()
          .describe('Optional default openedDate (YYYY-MM-DD) applied when using shorthand.'),
        lastFourDigits: z
          .string()
          .optional()
          .describe('Optional lastFourDigits applied when adding a single card via shorthand.'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) =>
      runTool('add_cards', () =>
        addCards(deps.repo, getCatalog(), {
          shorthand: args.shorthand,
          cards: args.cards?.map(card => ({ ...card, biltLegacyElection:
            card.biltLegacyElection === 'unconfirmed' ? null :
              card.biltLegacyElection === undefined ? undefined : card.biltLegacyElection === 'legacy' })),
          nickname: args.nickname,
          playerLabel: args.playerLabel,
          openedDate: args.openedDate,
          lastFourDigits: args.lastFourDigits,
          audit: makeAudit('add_cards'),
          now: getNow(),
        })
      )
  );

  // 5. update_card
  server.registerTool(
    'update_card',
    {
      title: 'Update Credit Card',
      description:
        'Update card metadata, openedDate, annual fee/SUB deadlines, lifecycleStatus (ACTIVE/CLOSED/PRODUCT_CHANGED), or append a timeline event. Serialize edits. On CONFLICT_REVISION refresh get_wallet_summary and review the changes before resubmitting.',
      inputSchema: {
        cardId: z.string().min(1).describe('Wallet card ID to update.'),
        nickname: z.string().optional().describe('Card nickname (pass empty string "" to clear).'),
        playerLabel: z.string().optional().describe('Household player label such as "P1" or "P2" (pass "" to clear).'),
        lastFourDigits: z.string().optional().describe('Last 4 digits (or 5 for Amex; pass "" to clear).'),
        openedDate: z.string().optional().describe('YYYY-MM-DD (pass "" to clear).'),
        biltFirstAnniversary: z.string().optional().describe('First Bilt billing anniversary from the issuer, YYYY-MM-DD.'),
        biltLegacyElection: z.enum(['legacy', 'automatic', 'unconfirmed']).optional().describe('Bilt holder’s confirmed election. Omit if unknown.'),
        lifecycleStatus: CardLifecycleStatusSchema.optional(),
        closedDate: z.string().optional().describe('YYYY-MM-DD (pass "" to clear).'),
        annualFeeAmount: z.number().finite().nonnegative().optional().describe('Annual fee USD amount (0 for no annual fee).'),
        annualFeeDueDate: z.string().optional().describe('YYYY-MM-DD (pass "" to clear).'),
        signupBonusDeadline: z.string().optional().describe('YYYY-MM-DD (pass "" to clear).'),
        spendDeadline: z.string().optional().describe('YYYY-MM-DD (pass "" to clear).'),
        productChangedFrom: z.string().optional().describe('Previous card name (pass "" to clear).'),
        productChangedTo: z.string().optional().describe('New card name (pass "" to clear).'),
        lifecycleNotes: z.string().optional().describe('Lifecycle notes (pass "" to clear).'),
        appendEvent: z
          .object({
            eventType: CardEventTypeSchema,
            eventDate: z.string().min(1).describe('YYYY-MM-DD.'),
            description: z.string().min(1),
            metadata: z
              .record(z.string(), z.string())
              .optional()
              .describe('Optional flat key-value string metadata.'),
          })
          .optional(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) =>
      runTool('update_card', () =>
        updateCard(deps.repo, getCatalog(), {
          ...args,
          biltLegacyElection: args.biltLegacyElection === 'unconfirmed' ? null :
            args.biltLegacyElection === undefined ? undefined : args.biltLegacyElection === 'legacy',
          audit: makeAudit('update_card'),
          now: getNow(),
        })
      )
  );

  // 6. delete_card
  server.registerTool(
    'delete_card',
    {
      title: 'Delete Credit Card',
      description:
        'Remove a physical card from the wallet. Full pre-deletion state is saved in the audit log for undo via undo_audit_entry.',
      inputSchema: {
        cardId: z.string().min(1).describe('Wallet card ID to delete.'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) =>
      runTool('delete_card', () =>
        deleteCard(deps.repo, {
          cardId: args.cardId,
          audit: makeAudit('delete_card'),
        })
      )
  );

  // 7. set_benefit_usage
  server.registerTool(
    'set_benefit_usage',
    {
      title: 'Set Benefit Usage',
      description:
        'Prefer the exact benefitStatusId from get_wallet_summary. For AMBIGUOUS_CARD or AMBIGUOUS_BENEFIT ask which candidate, then retry with its exact ID. Never guess a household card.',
      inputSchema: {
        ...benefitUsageItemShape,
        idempotencyKey: z
          .string()
          .min(1)
          .optional()
          .describe('Deterministic key so retries replay safely without double-counting.'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) =>
      runTool('set_benefit_usage', () =>
        setBenefitUsage(deps.repo, getCatalog(), {
          ...args,
          audit: makeAudit('set_benefit_usage', args.idempotencyKey),
          now: getNow(),
        })
      )
  );

  // 8. batch_set_benefit_usage
  server.registerTool(
    'batch_set_benefit_usage',
    {
      title: 'Batch Set Benefit Usage',
      description:
        'Atomically apply multiple perk usage updates in one transaction under a single undoable auditId.',
      inputSchema: {
        updates: z
          .array(benefitUsageItemSchema)
          .min(1)
          .describe('Array of benefit usage updates (same shape as set_benefit_usage).'),
        idempotencyKey: z
          .string()
          .min(1)
          .optional()
          .describe('Deterministic key for safe idempotent replay.'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) =>
      runTool('batch_set_benefit_usage', () =>
        batchSetBenefitUsage(deps.repo, getCatalog(), {
          updates: args.updates,
          idempotencyKey: args.idempotencyKey,
          audit: makeAudit('batch_set_benefit_usage', args.idempotencyKey),
          now: getNow(),
        })
      )
  );

  // 9. set_tracking_mode
  server.registerTool(
    'set_tracking_mode',
    {
      title: 'Set Benefit Tracking Mode',
      description:
        'Set cycle-independent tracking behavior (TRACK, AUTO_CLAIM, or IGNORE) for a standard or custom benefit. Leaving AUTO_CLAIM reverts only AUTO claims and preserves USER edits.',
      inputSchema: {
        benefitStatusId: z.string().min(1).optional(),
        cardId: z.string().min(1).optional(),
        cardQuery: z.string().optional(),
        benefitCatalogKey: z.string().optional(),
        benefitQuery: z.string().optional(),
        customBenefitId: z.string().optional(),
        playerLabel: z.string().optional(),
        lastFourDigits: z.string().optional(),
        mode: BenefitTrackingModeSchema.describe('TRACK (default), AUTO_CLAIM, or IGNORE.'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) =>
      runTool('set_tracking_mode', () =>
        setTrackingMode(deps.repo, getCatalog(), {
          ...args,
          audit: makeAudit('set_tracking_mode'),
          now: getNow(),
        })
      )
  );

  // 10. manage_custom_benefit
  server.registerTool(
    'manage_custom_benefit',
    {
      title: 'Manage Custom Benefit',
      description:
        'Create or delete a user-defined benefit not in the standard catalog (e.g. retention offers, certificates, custom statement credits).',
      inputSchema: {
        action: z.enum(['create', 'delete']).describe('"create" or "delete".'),
        description: z.string().optional().describe('Required for create.'),
        category: z.string().optional().describe('Required for create.'),
        maxAmount: z
          .number()
          .finite()
          .nonnegative()
          .optional()
          .describe('Optional USD amount; omit for non-monetary perks.'),
        frequency: BenefitFrequencySchema.optional().describe('Required for create.'),
        startDate: z.string().optional().describe('Required for create (YYYY-MM-DD).'),
        endDate: z.string().optional().describe('Optional end date (YYYY-MM-DD).'),
        creditCardId: z.string().optional().describe('Optional wallet card ID to attach this benefit to.'),
        cycleAlignment: BenefitCycleAlignmentSchema.optional(),
        fixedCycleStartMonth: z.number().int().min(1).max(12).optional(),
        fixedCycleDurationMonths: z.number().int().min(1).optional(),
        occurrencesInCycle: z.number().int().min(1).max(12).optional(),
        benefitId: z.string().optional().describe('Required for delete.'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) =>
      runTool('manage_custom_benefit', () => {
        const catalog = getCatalog();
        if (args.action === 'delete') {
          return manageCustomBenefit(deps.repo, catalog, {
            action: 'delete',
            benefitId: args.benefitId ?? '',
            audit: makeAudit('manage_custom_benefit'),
            now: getNow(),
          });
        }
        return manageCustomBenefit(deps.repo, catalog, {
          action: 'create',
          description: args.description ?? '',
          category: args.category ?? '',
          maxAmount: args.maxAmount ?? null,
          frequency: args.frequency ?? 'YEARLY',
          startDate: args.startDate ?? '',
          endDate: args.endDate,
          creditCardId: args.creditCardId,
          cycleAlignment: args.cycleAlignment,
          fixedCycleStartMonth: args.fixedCycleStartMonth,
          fixedCycleDurationMonths: args.fixedCycleDurationMonths,
          occurrencesInCycle: args.occurrencesInCycle,
          audit: makeAudit('manage_custom_benefit'),
          now: getNow(),
        });
      })
  );

  // 11. reconcile_statement_lines
  server.registerTool(
    'reconcile_statement_lines',
    {
      title: 'Reconcile Statement Lines',
      description:
        'Match normalized credit lines[] or raw statement CSV/text against open wallet perks and idempotently auto-apply unambiguous matches via SHA-256 lineFingerprint dedupe.',
      inputSchema: {
        lines: z
          .array(structuredStatementLineSchema)
          .optional()
          .describe('Pre-extracted positive-USD statement credit lines.'),
        text: z.string().optional().describe('Raw pasted CSV, TSV, or statement text.'),
        mode: z
          .enum(['apply', 'preview'])
          .optional()
          .default('apply')
          .describe('"apply" (default) records unambiguous matches; "preview" is dry-run.'),
        playerFilter: z.string().optional().describe('Optional household player filter.'),
        creditCardId: z.string().optional().describe('Optional card ID filter.'),
        idempotencyKey: z.string().min(1).optional().describe('Optional idempotency key.'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) =>
      runTool('reconcile_statement_lines', () =>
        reconcileStatementLines(deps.repo, getCatalog(), {
          lines: args.lines?.map((line) => ({
            postedDate: line.postedDate ?? null,
            description: line.description,
            amount: line.amount,
            cardDigitsHint: line.cardDigitsHint ?? null,
            cardMemberHint: line.cardMemberHint ?? null,
            cardProductHint: line.cardProductHint ?? null,
          })),
          text: args.text,
          mode: args.mode,
          playerFilter: args.playerFilter,
          creditCardId: args.creditCardId,
          idempotencyKey: args.idempotencyKey,
          audit: makeAudit('reconcile_statement_lines', args.idempotencyKey),
          now: getNow(),
        })
      )
  );

  // 12. export_expiring_ics
  server.registerTool(
    'export_expiring_ics',
    {
      title: 'Export Expiring Credits (.ics)',
      description:
        'Generate an RFC 5545 .ics calendar of safe-by charge deadlines (4-day default buffer, 7-day slow-posting floor) and 9 AM VALARM alerts.',
      inputSchema: {
        horizonDays: z
          .number()
          .int()
          .min(0)
          .optional()
          .default(45)
          .describe('Include open tracked credits expiring within this many days (default 45).'),
        playerLabel: z.string().optional().describe('Optional household player filter.'),
        baseBufferDays: z
          .union([z.literal(2), z.literal(4), z.literal(7)])
          .optional()
          .default(4)
          .describe('Base posting buffer in days (2, 4, or 7; slow-posting credits floor at 7).'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      runTool('export_expiring_ics', () =>
        exportExpiringIcs(deps.repo, getCatalog(), {
          horizonDays: args.horizonDays,
          playerLabel: args.playerLabel,
          baseBufferDays: args.baseBufferDays,
          now: getNow(),
        })
      )
  );

  // 13. undo_audit_entry
  server.registerTool(
    'undo_audit_entry',
    {
      title: 'Undo or Inspect Audit Log',
      description:
        'List recent ledger mutations (listRecentLimit) or revert a prior write (auditId) by restoring its before snapshot and appending a compensating audit row.',
      inputSchema: {
        auditId: z.string().min(1).optional().describe('Audit entry ID (aud_...) to revert.'),
        listRecentLimit: z
          .number()
          .int()
          .min(1)
          .max(500)
          .optional()
          .describe('When auditId is omitted, return the N most recent audit entries (default 10).'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) =>
      runTool('undo_audit_entry', () =>
        undoOrListAuditEntries(deps.repo, {
          auditId: args.auditId,
          listRecentLimit: args.listRecentLimit,
          audit: makeAudit('undo_audit_entry'),
        })
      )
  );

  // 14. ingest_benefit_status
  server.registerTool(
    'ingest_benefit_status',
    {
      title: 'Ingest Structured Benefit Status',
      description:
        'Preferred single-call write for any free-form user card/perk dump, spreadsheet, portal screenshot, or statement lines: pass natural card names or shorthands (e.g. "Amex Plat", "VX", "BoA PRE", "CIP", "USB AR") directly in cards[] without pre-calling list_catalog per card. Matches existing cards without duplicating (creating missing cards when allowed), applies tracking modes and monetary/non-monetary benefit statuses, optionally reconciles statement lines under one idempotent auditId, and flags ambiguous/unresolved entries with catalog suggestions without aborting valid updates.',
      inputSchema: IngestBenefitStatusInputShape,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) =>
      runTool('ingest_benefit_status', () =>
        ingestBenefitStatus(deps.repo, getCatalog(), {
          cards: args.cards,
          statementText: args.statementText,
          statementLines: args.statementLines,
          createMissingCards: args.createMissingCards,
          dryRun: args.dryRun,
          idempotencyKey: args.idempotencyKey,
          audit: makeAudit('ingest_benefit_status', args.idempotencyKey),
          now: getNow(),
        })
      )
  );

  // 15. recommend_best_card
  server.registerTool(
    'recommend_best_card',
    {
      title: 'Recommend Best Card to Use',
      description:
        'Deterministic "which card should I swipe?" advisor over the user\'s active wallet. Parses EN/ZH merchants and categories (e.g. "Costco", "Amazon", "Whole Foods", "日本拉面", "交税"), enforces merchant network rules (Visa-only at Costco), applies FTF & U.S.-only fallbacks on foreign spend, handles Robinhood Gold FTF date splits, compares points vs cashback valuations, warns on unactivated rotating 5% quarters, and surfaces unused active statement-credit perks matching the spend (Active Perk Synergy).',
      inputSchema: {
        query: z
          .string()
          .min(1)
          .describe(
            'Natural-language EN/ZH spend description, merchant, or category (e.g. "Costco", "Whole Foods", "Tokyo dining", "日本拉面", "交税", "Apple Pay").',
          ),
        category: z
          .enum(SPEND_CATEGORIES)
          .optional()
          .describe('Optional explicit spend category override.'),
        isForeignTransaction: z
          .boolean()
          .optional()
          .describe('Set true for foreign/non-USD spend (auto-detected from location keywords when omitted).'),
        valuationMode: z
          .enum(['points', 'cashback'])
          .optional()
          .default('points')
          .describe('"points" (default conservative CPP table) or "cashback" (pure cash-floor valuation).'),
        cppOverrides: z
          .record(z.string(), z.number().min(0.01))
          .optional()
          .describe('Optional per-currency CPP overrides (e.g. { "chase_ur": 2.0, "amex_mr": 1.8 }).'),
        playerLabel: z
          .string()
          .optional()
          .describe('Optional household player filter (e.g. "P1" or "P2").'),
        includeCatalogGaps: z
          .boolean()
          .optional()
          .default(false)
          .describe('When true, also returns up to 3 unowned catalog cards that beat the user\'s best wallet card.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .default(3)
          .describe('Total ranked cards to return (bestCard + runnerUps, default 3).'),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async (args) =>
      runTool(
        'recommend_best_card',
        () =>
          recommendBestCard(deps.repo, getCatalog(), {
            query: args.query,
            category: args.category,
            isForeignTransaction: args.isForeignTransaction,
            valuationMode: args.valuationMode,
            cppOverrides: args.cppOverrides,
            playerLabel: args.playerLabel,
            includeCatalogGaps: args.includeCatalogGaps,
            limit: args.limit,
            now: getNow(),
          }),
        args as Record<string, unknown>,
      ),
  );

  // 16. report_issue
  server.registerTool(
    'report_issue',
    {
      title: 'Report User Issue',
      description:
        'Submit a user-reported bug, missing card/perk, wrong/stale benefit rule, or feature request to Perks Reminder maintainers and receive a tracking issueId receipt. Confirm with the user before sending external feedback, and NEVER include raw PII (emails, names, SSNs), full card numbers, or tokens/credentials.',
      inputSchema: AgentIssueInputShape,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) =>
      runTool('report_issue', () =>
        reportAgentIssue(args, {
          submitIssue: deps.submitIssue,
          actor: defaultActor,
          clientName: deps.clientName,
        })
      ),
  );
}

/**
 * Convenience helper that creates an `McpServer` configured with canonical
 * `PERKS_REMINDER_SERVER_INFO` and registers all 16 tools.
 */
export function createPerksMcpServer(deps: RegisterPerksToolsDeps): McpServer {
  const server = new McpServer(PERKS_REMINDER_SERVER_INFO);
  registerPerksTools(server, deps);
  return server;
}
