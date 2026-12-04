// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  CHASE_SYNC_PROPOSAL_PURPOSE,
  createAmexSyncProposal,
  verifyAmexSyncProposal,
} from "@/lib/amex-sync/proposal";
import {
  loadIssuerSyncDestinationContext,
  type IssuerSyncPersistencePolicy,
} from "@/lib/amex-sync/repository";
import {
  executeIssuerPlanConfirmation,
  publicSyncPreviewRows,
  type PublicAmexSyncRowResult,
} from "@/lib/amex-sync/service";
import type { ChaseSyncEnvelope } from "@/lib/chase-benefit-reader/sync-contract";
import {
  CHASE_PERSISTENCE_POLICY,
  isGloballyAuthorizedChaseCard,
  planChaseSync,
} from "./authority";

export interface ChaseSyncCardSkip {
  destinationCardId: string;
  reason: "destination_last_four_required";
  label: string;
  editHref: string;
}

function missingLastFourCardSkips(
  context: Awaited<ReturnType<typeof loadIssuerSyncDestinationContext>>,
  userId: string,
): ChaseSyncCardSkip[] {
  return context.cards
    .filter((card) =>
      card.userId === userId
      && isGloballyAuthorizedChaseCard(card)
      && !/^\d{4}$/.test(card.lastFourDigits ?? ""))
    .map((card) => ({
      destinationCardId: card.id,
      reason: "destination_last_four_required" as const,
      label: (card.displayName?.trim() || "Chase card").slice(0, 200),
      editHref: `/cards/${encodeURIComponent(card.id)}/edit#lastFourDigits`,
    }))
    .sort((left, right) => left.destinationCardId.localeCompare(right.destinationCardId));
}

export async function previewChaseSync(input: {
  userId: string;
  envelope: ChaseSyncEnvelope;
  mode: "preview" | "write";
  hmacKey: string;
  now?: Date;
}): Promise<{
  mode: "preview" | "write";
  rows: PublicAmexSyncRowResult[];
  proposalToken: string;
  proposalExpiresAt: string;
  cardSkips: ChaseSyncCardSkip[];
}> {
  const now = input.now ?? new Date();
  const context = await loadIssuerSyncDestinationContext(input.userId, "CHASE");
  const plan = planChaseSync({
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
    purpose: CHASE_SYNC_PROPOSAL_PURPOSE,
  });
  return {
    mode: input.mode,
    rows: publicSyncPreviewRows(plan),
    proposalToken: proposal.token,
    proposalExpiresAt: proposal.body.expiresAt,
    cardSkips: missingLastFourCardSkips(context, input.userId),
  };
}

export async function confirmChaseSync(input: {
  userId: string;
  envelope: ChaseSyncEnvelope;
  proposalToken: string;
  hmacKey: string;
  now?: Date;
  policyOverride?: IssuerSyncPersistencePolicy;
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
    expectedPurpose: CHASE_SYNC_PROPOSAL_PURPOSE,
  });
  const context = await loadIssuerSyncDestinationContext(input.userId, "CHASE");
  const plan = planChaseSync({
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
    policy: input.policyOverride ?? CHASE_PERSISTENCE_POLICY,
  });
}
