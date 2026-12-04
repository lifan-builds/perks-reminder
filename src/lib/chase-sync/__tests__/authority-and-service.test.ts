// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type {
  AmexSyncDestinationContext,
  DestinationCardSnapshot,
} from "@/lib/amex-sync/authority";
import {
  createAmexSyncProposal,
  verifyAmexSyncProposal,
} from "@/lib/amex-sync/proposal";
import { parseChaseSyncEnvelope } from "@/lib/chase-benefit-reader/sync-contract";
import { planChaseSync } from "../authority";
import { resolveChaseSyncConfiguration } from "../mode";

const NOW = new Date("2026-12-04T15:00:00.000Z");
const SCAN_TIME = "2026-12-04T14:58:00.000Z";
const USER_ID = "user-chase-1";
const HMAC_KEY = "synthetic-chase-hmac-key-at-least-32-chars!!";

function buildCsrDestinationCard(lastFourDigits: string | null = "4821"): DestinationCardSnapshot {
  const predefinedCardId = "predef-csr";
  const cardId = "card-csr-1";
  return {
    id: cardId,
    userId: USER_ID,
    issuer: "Chase",
    displayName: "Chase Sapphire Reserve",
    lastFourDigits,
    lifecycleStatus: "ACTIVE",
    predefinedCard: {
      id: predefinedCardId,
      catalogKey: "card:csr",
      name: "Chase Sapphire Reserve",
      issuer: "Chase",
      productKey: null,
      retiredAt: null,
      benefits: [
        {
          id: "predef-csr-travel",
          predefinedCardId,
          catalogKey: "benefit:csr:300-annual-travel-credit",
          category: "Travel",
          description: "$300 Annual Travel Credit",
          percentage: 100,
          maxAmount: 300,
          frequency: "YEARLY",
          cycleAlignment: "CARD_ANNIVERSARY",
          fixedCycleDurationMonths: null,
          fixedCycleStartMonth: null,
          occurrencesInCycle: 1,
          productKey: null,
          creditFamilyKey: null,
          periodKey: null,
          retiredAt: null,
          statuses: [{
            id: "status-csr-travel",
            benefitId: null,
            predefinedBenefitId: "predef-csr-travel",
            userId: USER_ID,
            creditCardId: cardId,
            occurrenceIndex: 0,
            cycleStartDate: new Date("2026-04-01T00:00:00.000Z"),
            cycleEndDate: new Date("2027-03-31T23:59:59.999Z"),
            usedAmount: 0,
            isCompleted: false,
            completedAt: null,
            isNotUsable: false,
            updatedAt: NOW,
            provenance: null,
          }],
        },
        {
          id: "predef-csr-edit",
          predefinedCardId,
          catalogKey: "benefit:csr:250-the-edit-credit-up-to-2-prepaid-bookings-annually",
          category: "Travel",
          description: "$250 The Edit Credit (up to 2 prepaid bookings annually)",
          percentage: 100,
          maxAmount: 250,
          frequency: "YEARLY",
          cycleAlignment: "CARD_ANNIVERSARY",
          fixedCycleDurationMonths: null,
          fixedCycleStartMonth: null,
          occurrencesInCycle: 2,
          productKey: null,
          creditFamilyKey: null,
          periodKey: null,
          retiredAt: null,
          statuses: [0, 1].map((occurrenceIndex) => ({
            id: `status-csr-edit-${occurrenceIndex}`,
            benefitId: null,
            predefinedBenefitId: "predef-csr-edit",
            userId: USER_ID,
            creditCardId: cardId,
            occurrenceIndex,
            cycleStartDate: new Date("2026-04-01T00:00:00.000Z"),
            cycleEndDate: new Date("2027-03-31T23:59:59.999Z"),
            usedAmount: 0,
            isCompleted: false,
            completedAt: null,
            isNotUsable: false,
            updatedAt: NOW,
            provenance: null,
          })),
        },
      ],
    },
  };
}

describe("Chase sync authority, multi-occurrence split, & proposal domain separation", () => {
  it("plans anniversary travel credits and splits CSR The Edit ($320 of $500) across 2 x $250 occurrences", () => {
    const envelope = parseChaseSyncEnvelope({
      envelopeVersion: "chase-sync-envelope/1",
      observationContractVersion: "chase-benefits/1",
      scanId: "22222222-2222-4222-8222-222222222222",
      scanFinishedAt: SCAN_TIME,
      cards: [{
        sourceLocalCardId: "11111111-1111-4111-8111-111111111111",
        providerProductName: "Chase Sapphire Reserve",
        productKey: "chase-sapphire-reserve",
        endingDigits: "4821",
        observedAt: SCAN_TIME,
        parserVersion: "chase-reader-us/2.0.0",
        rows: [
          {
            providerTitle: "$300 Annual Travel Credit",
            providerCategory: "usage",
            sourceCreditKey: "chase-sapphire-reserve:travel",
            creditFamilyKey: "chase-sapphire-reserve:travel",
            sourcePeriod: { kind: "calendar_date_range", startDate: "2026-01-01", endDate: "2026-12-31", timeZone: "UTC" },
            enrollmentState: "not_required",
            completionState: "incomplete",
            earnedOrUsed: { value: "180", unit: "USD", currency: "USD" },
            targetOrLimit: { value: "300", unit: "USD", currency: "USD" },
          },
          {
            providerTitle: "$500 The Edit by Chase Travel Credit",
            providerCategory: "usage",
            sourceCreditKey: "chase-sapphire-reserve:the-edit",
            creditFamilyKey: "chase-sapphire-reserve:the-edit",
            sourcePeriod: { kind: "calendar_date_range", startDate: "2026-01-01", endDate: "2026-12-31", timeZone: "UTC" },
            enrollmentState: "not_required",
            completionState: "incomplete",
            earnedOrUsed: { value: "320", unit: "USD", currency: "USD" },
            targetOrLimit: { value: "500", unit: "USD", currency: "USD" },
          },
        ],
      }],
      exclusions: [],
    });

    const context: AmexSyncDestinationContext = { cards: [buildCsrDestinationCard("4821")] };
    const plan = planChaseSync({
      envelope,
      context,
      userId: USER_ID,
      now: NOW,
      transitionTime: NOW,
    });

    expect(plan.rows).toHaveLength(3);
    const travel = plan.rows.find((r) => r.creditFamilyKey === "chase-sapphire-reserve:travel")!;
    expect(travel.disposition).toBe("proposed");
    expect(travel.after).toMatchObject({ usedAmount: 180, isCompleted: false });

    const editRows = plan.rows.filter((r) => r.creditFamilyKey === "chase-sapphire-reserve:the-edit");
    expect(editRows).toHaveLength(2);
    expect(editRows[0].atomicGroupIdentity).toBe(editRows[1].atomicGroupIdentity);
    expect(editRows[0].after).toMatchObject({ usedAmount: 250, isCompleted: true });
    expect(editRows[1].after).toMatchObject({ usedAmount: 70, isCompleted: false });

    const chaseProposal = createAmexSyncProposal({
      userId: USER_ID,
      mode: "write",
      plan,
      key: HMAC_KEY,
      now: NOW,
      scanFinishedAt: SCAN_TIME,
      purpose: "chase-sync-confirm",
    });

    expect(() =>
      verifyAmexSyncProposal({
        token: chaseProposal.token,
        key: HMAC_KEY,
        userId: USER_ID,
        expectedMode: "write",
        now: NOW,
      }),
    ).toThrow("proposal_invalid");

    expect(
      verifyAmexSyncProposal({
        token: chaseProposal.token,
        key: HMAC_KEY,
        userId: USER_ID,
        expectedMode: "write",
        now: NOW,
        expectedPurpose: "chase-sync-confirm",
      }).purpose,
    ).toBe("chase-sync-confirm");
  });

  it("skips with destination_last_four_required when the owned Chase card lacks 4 ending digits", () => {
    const envelope = parseChaseSyncEnvelope({
      envelopeVersion: "chase-sync-envelope/1",
      observationContractVersion: "chase-benefits/1",
      scanId: "22222222-2222-4222-8222-222222222222",
      scanFinishedAt: SCAN_TIME,
      cards: [{
        sourceLocalCardId: "11111111-1111-4111-8111-111111111111",
        providerProductName: "Chase Sapphire Reserve",
        productKey: "chase-sapphire-reserve",
        endingDigits: "4821",
        observedAt: SCAN_TIME,
        parserVersion: "chase-reader-us/2.0.0",
        rows: [{
          providerTitle: "$300 Annual Travel Credit",
          providerCategory: "usage",
          sourceCreditKey: "chase-sapphire-reserve:travel",
          creditFamilyKey: "chase-sapphire-reserve:travel",
          sourcePeriod: { kind: "calendar_date_range", startDate: "2026-01-01", endDate: "2026-12-31", timeZone: "UTC" },
          enrollmentState: "not_required",
          completionState: "incomplete",
          earnedOrUsed: { value: "100", unit: "USD", currency: "USD" },
          targetOrLimit: { value: "300", unit: "USD", currency: "USD" },
        }],
      }],
      exclusions: [],
    });

    const plan = planChaseSync({
      envelope,
      context: { cards: [buildCsrDestinationCard(null)] },
      userId: USER_ID,
      now: NOW,
      transitionTime: NOW,
    });

    expect(plan.rows[0].disposition).toBe("skipped");
    expect(plan.rows[0].reason).toBe("destination_last_four_required");
  });

  it("resolves CHASE_SYNC_MODE with fallback to AMEX_SYNC_MODE", () => {
    expect(resolveChaseSyncConfiguration({ AMEX_SYNC_MODE: "write", AMEX_SYNC_HMAC_KEY: HMAC_KEY })).toEqual({
      mode: "write",
      hmacKey: HMAC_KEY,
    });
    expect(resolveChaseSyncConfiguration({ CHASE_SYNC_MODE: "off", AMEX_SYNC_MODE: "write", AMEX_SYNC_HMAC_KEY: HMAC_KEY })).toEqual({
      mode: "off",
      hmacKey: null,
    });
  });
});
