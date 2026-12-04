// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { type AmexSyncEnvelope } from "@/lib/amex-benefit-reader/sync-contract";
import {
  amexDestinationAuthorityRowDigest,
  isGloballyAuthorizedAmexCard,
  planAmexSync,
  syncIdempotencyKey,
  type AmexSyncPlan,
} from "./authority";
import {
  amexSyncProposalAuthorityRowDigest,
  createAmexSyncProposal,
  digestAmexSyncProposalIdentities,
  verifyAmexSyncProposal,
} from "./proposal";
import {
  AMEX_SYNC_ATTEMPT_LEASE_MS,
  applyAmexSyncGroup,
  applyAmexSyncRow,
  claimAmexSyncAttempt,
  completeAmexSyncAttempt,
  createAmexSyncAttempt,
  findAmexSyncAttempt,
  loadAmexSyncDestinationContext,
  recordCurrentAmexSyncRow,
  recordFailedAmexSyncRow,
  recordNonAppliedAmexSyncRow,
  type IssuerSyncPersistencePolicy,
  type StoredAttemptResult,
  type StoredRowResult,
} from "./repository";

export interface PublicAmexSyncRowResult {
  sourceRowIdentity: string;
  atomicGroupIdentity: string;
  sourceLocalCardId: string;
  productKey: string;
  creditFamilyKey: string;
  disposition: "proposed" | "updated" | "unchanged" | "skipped" | "failed";
  reason: string;
  destinationCardId: string | null;
  before: AmexSyncPlan["rows"][number]["before"];
  after: AmexSyncPlan["rows"][number]["after"];
  changes: AmexSyncPlan["rows"][number]["changes"];
}

function publicPreviewRows(plan: AmexSyncPlan): PublicAmexSyncRowResult[] {
  return plan.rows.map((row) => ({
    sourceRowIdentity: row.sourceRowIdentity,
    atomicGroupIdentity: row.atomicGroupIdentity,
    sourceLocalCardId: row.sourceLocalCardId,
    productKey: row.productKey,
    creditFamilyKey: row.creditFamilyKey,
    disposition: row.disposition,
    reason: row.reason,
    destinationCardId: row.destinationCardId,
    before: row.before,
    after: row.after,
    changes: row.changes,
  }));
}

export interface AmexSyncCardSkip {
  destinationCardId: string;
  reason: "destination_last_five_required";
  label: string;
  editHref: string;
}

function missingLastFiveCardSkips(context: Awaited<ReturnType<typeof loadAmexSyncDestinationContext>>, userId: string): AmexSyncCardSkip[] {
  return context.cards
    .filter((card) => card.userId === userId
      && isGloballyAuthorizedAmexCard(card)
      && !/^\d{5}$/.test(card.lastFourDigits ?? ""))
    .map((card) => ({
      destinationCardId: card.id,
      reason: "destination_last_five_required" as const,
      label: (card.displayName?.trim() || "American Express card").slice(0, 200),
      editHref: `/cards/${encodeURIComponent(card.id)}/edit#lastFourDigits`,
    }))
    .sort((left, right) => left.destinationCardId.localeCompare(right.destinationCardId));
}

export async function previewAmexSync(input: {
  userId: string;
  envelope: AmexSyncEnvelope;
  mode: "preview" | "write";
  hmacKey: string;
  now?: Date;
}): Promise<{
  mode: "preview" | "write";
  rows: PublicAmexSyncRowResult[];
  proposalToken: string;
  proposalExpiresAt: string;
  cardSkips: AmexSyncCardSkip[];
}> {
  const now = input.now ?? new Date();
  const context = await loadAmexSyncDestinationContext(input.userId);
  const plan = planAmexSync({
    envelope: input.envelope,
    context,
    userId: input.userId,
    now,
    transitionTime: now,
  });
  const proposal = createAmexSyncProposal({
    userId: input.userId,
    mode: input.mode,
    plan,
    key: input.hmacKey,
    now,
    scanFinishedAt: input.envelope.scanFinishedAt,
  });
  return {
    mode: input.mode,
    rows: publicPreviewRows(plan),
    proposalToken: proposal.token,
    proposalExpiresAt: proposal.body.expiresAt,
    cardSkips: missingLastFiveCardSkips(context, input.userId),
  };
}

function failedStoredResult(
  row: AmexSyncPlan["rows"][number],
  reasonCode: "conflict_repreview_required" | "persistence_failed",
): StoredRowResult {
  return {
    sourceRowIdentity: row.sourceRowIdentity,
    disposition: "FAILED",
    reasonCode,
    destinationCardId: row.destinationCardId,
    beforeUsedAmount: row.before?.usedAmount ?? null,
    beforeIsCompleted: row.before?.isCompleted ?? null,
    beforeCompletedAt: row.before?.completedAt ?? null,
    beforeIsNotUsable: row.before?.isNotUsable ?? null,
    afterUsedAmount: row.after?.usedAmount ?? null,
    afterIsCompleted: row.after?.isCompleted ?? null,
    afterCompletedAt: row.after?.completedAt ?? null,
    afterIsNotUsable: row.after?.isNotUsable ?? null,
  };
}

function storedStatusProjection(
  result: StoredRowResult,
  prefix: "before" | "after",
): AmexSyncPlan["rows"][number]["before"] {
  const usedAmount = prefix === "before" ? result.beforeUsedAmount : result.afterUsedAmount;
  const isCompleted = prefix === "before" ? result.beforeIsCompleted : result.afterIsCompleted;
  const completedAt = prefix === "before" ? result.beforeCompletedAt : result.afterCompletedAt;
  const isNotUsable = prefix === "before" ? result.beforeIsNotUsable : result.afterIsNotUsable;
  if (usedAmount === null && isCompleted === null && completedAt === null && isNotUsable === null) return null;
  if (usedAmount === null || isCompleted === null || isNotUsable === null) {
    throw new Error("conflict_repreview_required");
  }
  const completedAtInstant = completedAt === null
    ? null
    : completedAt instanceof Date
      ? completedAt.toISOString()
      : new Date(completedAt).toISOString();
  return {
    usedAmount: Number(usedAmount),
    isCompleted,
    completedAt: completedAtInstant,
    isNotUsable,
  };
}

function replayResults(
  plan: AmexSyncPlan,
  stored: StoredRowResult[],
): PublicAmexSyncRowResult[] {
  const byIdentity = new Map(stored.map((result) => [result.sourceRowIdentity, result]));
  if (stored.length !== plan.rows.length || byIdentity.size !== plan.rows.length) {
    throw new Error("conflict_repreview_required");
  }
  return plan.rows.map((row) => {
    const result = byIdentity.get(row.sourceRowIdentity);
    if (!result || result.destinationCardId !== row.destinationCardId) throw new Error("conflict_repreview_required");
    const disposition = result.disposition === "UPDATED"
      ? "updated"
      : result.disposition === "UNCHANGED"
        ? "unchanged"
        : result.disposition === "FAILED"
          ? "failed"
          : "skipped";
    const before = storedStatusProjection(result, "before");
    const after = storedStatusProjection(result, "after");
    return {
      sourceRowIdentity: row.sourceRowIdentity,
      atomicGroupIdentity: row.atomicGroupIdentity,
      sourceLocalCardId: row.sourceLocalCardId,
      productKey: row.productKey,
      creditFamilyKey: row.creditFamilyKey,
      disposition,
      reason: result.reasonCode,
      destinationCardId: result.destinationCardId,
      before,
      after,
      changes: {
        amountDecrease: before !== null && after !== null && after.usedAmount < before.usedAmount,
        amountIncrease: before !== null && after !== null && after.usedAmount > before.usedAmount,
        completionSet: before !== null && after !== null && !before.isCompleted && after.isCompleted,
        completionCleared: before !== null && after !== null && before.isCompleted && !after.isCompleted,
      },
    };
  });
}

function replayCompletedAttempt(
  plan: AmexSyncPlan,
  attempt: { id: string; rowAudits: StoredRowResult[] },
) {
  const auditedIdentities = new Set(attempt.rowAudits.map((row) => row.sourceRowIdentity));
  if (attempt.rowAudits.length !== plan.rows.length
    || auditedIdentities.size !== plan.rows.length
    || plan.rows.some((row) => !auditedIdentities.has(row.sourceRowIdentity))) {
    throw new Error("conflict_repreview_required");
  }
  const rows = replayResults(plan, attempt.rowAudits);
  return {
    attemptId: attempt.id,
    replayed: true as const,
    rows,
    updatedCount: rows.filter((row) => row.disposition === "updated").length,
  };
}

function proposalMatchesRowIdentities(
  proposal: ReturnType<typeof verifyAmexSyncProposal>,
  plan: AmexSyncPlan,
): boolean {
  return proposal.envelopeDigest === plan.envelopeDigest
    && proposal.rowCount === plan.rows.length
    && proposal.sourceRowIdentitiesDigest === digestAmexSyncProposalIdentities(
      plan.rows.map((row) => row.sourceRowIdentity),
    )
    && proposal.atomicGroupIdentitiesDigest === digestAmexSyncProposalIdentities(
      plan.rows.map((row) => row.atomicGroupIdentity),
    );
}

function proposalMatchesPlan(
  proposal: ReturnType<typeof verifyAmexSyncProposal>,
  plan: AmexSyncPlan,
): boolean {
  return proposalMatchesRowIdentities(proposal, plan)
    && proposal.rowCount === plan.rows.length
    && proposal.destinationAuthorityDigest === plan.destinationAuthorityDigest
    && proposal.beforeStateDigest === plan.beforeStateDigest;
}

function proposalMatchesRetryablePlan(
  proposal: ReturnType<typeof verifyAmexSyncProposal>,
  plan: AmexSyncPlan,
  stored: StoredRowResult[],
): boolean {
  if (proposal.rowCount !== plan.rows.length) return false;
  const terminalIdentities = new Set(
    stored
      .filter((result) => result.disposition !== "FAILED")
      .map((result) => result.sourceRowIdentity),
  );
  return plan.rows.every((row, index) => terminalIdentities.has(row.sourceRowIdentity)
    || amexSyncProposalAuthorityRowDigest(proposal, index) === amexDestinationAuthorityRowDigest(row));
}

function isAmexSyncAttemptLeaseActive(confirmedAt: Date, now: Date): boolean {
  return now.getTime() - confirmedAt.getTime() < AMEX_SYNC_ATTEMPT_LEASE_MS;
}

type AcquiredAttempt =
  | { kind: "replayed"; response: ReturnType<typeof replayCompletedAttempt> }
  | { kind: "claimed"; attemptId: string };

async function acquireExistingAttempt(input: {
  attempt: StoredAttemptResult;
  userId: string;
  idempotencyKey: string;
  proposal: ReturnType<typeof verifyAmexSyncProposal>;
  plan: AmexSyncPlan;
  now: Date;
}): Promise<AcquiredAttempt> {
  const { attempt, userId, idempotencyKey, proposal, plan, now } = input;
  if (attempt.state === "COMPLETED") {
    return { kind: "replayed", response: replayCompletedAttempt(plan, attempt) };
  }
  if (attempt.state === "PROCESSING" && isAmexSyncAttemptLeaseActive(attempt.confirmedAt, now)) {
    throw new Error("attempt_in_progress");
  }
  if (!proposalMatchesRetryablePlan(proposal, plan, attempt.rowAudits)) {
    throw new Error("conflict_repreview_required");
  }
  const claimed = await claimAmexSyncAttempt({
    attemptId: attempt.id,
    userId,
    now,
  });
  if (!claimed) {
    const latest = await findAmexSyncAttempt(userId, idempotencyKey);
    if (latest?.state === "COMPLETED") {
      return { kind: "replayed", response: replayCompletedAttempt(plan, latest) };
    }
    throw new Error("attempt_in_progress");
  }
  return { kind: "claimed", attemptId: attempt.id };
}

export function publicSyncPreviewRows(plan: AmexSyncPlan): PublicAmexSyncRowResult[] {
  return publicPreviewRows(plan);
}

export async function executeIssuerPlanConfirmation(input: {
  userId: string;
  proposal: ReturnType<typeof verifyAmexSyncProposal>;
  plan: AmexSyncPlan;
  now: Date;
  policy?: IssuerSyncPersistencePolicy;
}): Promise<{
  attemptId: string;
  replayed: boolean;
  rows: PublicAmexSyncRowResult[];
  updatedCount: number;
}> {
  const { proposal, plan, now, policy } = input;
  if (!proposalMatchesRowIdentities(proposal, plan)) throw new Error("conflict_repreview_required");

  const idempotencyKey = syncIdempotencyKey(input.userId, plan);
  const existing = await findAmexSyncAttempt(input.userId, idempotencyKey);
  let attemptId: string;
  if (existing) {
    const acquired = await acquireExistingAttempt({
      attempt: existing,
      userId: input.userId,
      idempotencyKey,
      proposal,
      plan,
      now,
    });
    if (acquired.kind === "replayed") return acquired.response;
    attemptId = acquired.attemptId;
  } else {
    if (!proposalMatchesPlan(proposal, plan)) throw new Error("conflict_repreview_required");
    try {
      attemptId = (await createAmexSyncAttempt({
        userId: input.userId,
        idempotencyKey,
        envelopeDigest: plan.envelopeDigest,
        confirmedAt: now,
        expiresAt: new Date(proposal.expiresAt),
      })).id;
    } catch {
      const raced = await findAmexSyncAttempt(input.userId, idempotencyKey);
      if (!raced) throw new Error("attempt_unavailable");
      const acquired = await acquireExistingAttempt({
        attempt: raced,
        userId: input.userId,
        idempotencyKey,
        proposal,
        plan,
        now,
      });
      if (acquired.kind === "replayed") return acquired.response;
      attemptId = acquired.attemptId;
    }
  }

  const results: StoredRowResult[] = [];
  const groups = new Map<string, AmexSyncPlan["rows"]>();
  plan.rows.forEach((row) => {
    const group = groups.get(row.atomicGroupIdentity) ?? [];
    group.push(row);
    groups.set(row.atomicGroupIdentity, group);
  });
  const applyGroup = async (groupRows: AmexSyncPlan["rows"]): Promise<void> => {
    const isAtomicWriteGroup = groupRows.length > 1 && groupRows.every((row) =>
      row.disposition === "proposed" || (row.disposition === "unchanged" && row.reason === "already_current"));
    if (isAtomicWriteGroup) {
      try {
        results.push(...await applyAmexSyncGroup(
          policy ? { attemptId, userId: input.userId, rows: groupRows, policy } : { attemptId, userId: input.userId, rows: groupRows },
        ));
      } catch (error) {
        const reason = error instanceof Error && error.message === "conflict_repreview_required"
          ? "conflict_repreview_required" as const
          : "persistence_failed" as const;
        for (const row of groupRows) {
          try {
            results.push(await (policy
              ? recordFailedAmexSyncRow(attemptId, row, reason, policy)
              : recordFailedAmexSyncRow(attemptId, row, reason)));
          } catch {
            results.push(failedStoredResult(row, reason));
          }
        }
      }
      return;
    }

    for (const row of groupRows) {
      try {
        if (row.disposition === "skipped" || row.reason === "unchanged_replay") {
          results.push(await (policy
            ? recordNonAppliedAmexSyncRow(attemptId, row, policy)
            : recordNonAppliedAmexSyncRow(attemptId, row)));
        } else {
          results.push(row.disposition === "proposed"
            ? await applyAmexSyncRow(policy ? { attemptId, userId: input.userId, row, policy } : { attemptId, userId: input.userId, row })
            : await recordCurrentAmexSyncRow(policy ? { attemptId, userId: input.userId, row, policy } : { attemptId, userId: input.userId, row }));
        }
      } catch (error) {
        const reason = error instanceof Error && error.message === "conflict_repreview_required"
          ? "conflict_repreview_required" as const
          : "persistence_failed" as const;
        try {
          results.push(await (policy
            ? recordFailedAmexSyncRow(attemptId, row, reason, policy)
            : recordFailedAmexSyncRow(attemptId, row, reason)));
        } catch {
          results.push(failedStoredResult(row, reason));
        }
      }
    }
  };
  const byCard = new Map<string, AmexSyncPlan["rows"][]>();
  for (const group of Array.from(groups.values())) {
    const cardKey = group[0].destinationCardId ?? group[0].sourceLocalCardId;
    const cardGroups = byCard.get(cardKey) ?? [];
    cardGroups.push(group);
    byCard.set(cardKey, cardGroups);
  }
  const pendingCards = Array.from(byCard.values());
  let nextCard = 0;
  const worker = async (): Promise<void> => {
    while (nextCard < pendingCards.length) {
      const cardGroups = pendingCards[nextCard++];
      for (const group of cardGroups) await applyGroup(group);
    }
  };
  await Promise.all(Array.from({ length: Math.min(2, pendingCards.length) }, worker));
  const rows = replayResults(plan, results);
  const finalized = await completeAmexSyncAttempt(attemptId, results, now);
  if (!finalized) {
    const latest = await findAmexSyncAttempt(input.userId, idempotencyKey);
    if (latest?.state === "COMPLETED") return replayCompletedAttempt(plan, latest);
    throw new Error("attempt_in_progress");
  }
  return { attemptId, replayed: false, rows, updatedCount: rows.filter((row) => row.disposition === "updated").length };
}

export async function confirmAmexSync(input: {
  userId: string;
  envelope: AmexSyncEnvelope;
  proposalToken: string;
  hmacKey: string;
  now?: Date;
}): Promise<{
  attemptId: string;
  replayed: boolean;
  rows: PublicAmexSyncRowResult[];
  updatedCount: number;
}> {
  const now = input.now ?? new Date();
  const proposal = verifyAmexSyncProposal({
    token: input.proposalToken,
    key: input.hmacKey,
    userId: input.userId,
    expectedMode: "write",
    now,
  });
  const context = await loadAmexSyncDestinationContext(input.userId);
  const plan = planAmexSync({
    envelope: input.envelope,
    context,
    userId: input.userId,
    now,
    transitionTime: new Date(proposal.transitionTime),
  });
  return executeIssuerPlanConfirmation({
    userId: input.userId,
    proposal,
    plan,
    now,
  });
}
