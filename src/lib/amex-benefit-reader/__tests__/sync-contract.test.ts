// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { NormalizedBenefitObservationV3, StoreEnvelopeV1 } from "../contract";
import {
  AMEX_SYNC_MAX_BYTES,
  canonicalJson,
  digestAmexSyncEnvelope,
  isSyncEnvelopeFresh,
  parseAmexSyncEnvelope,
  projectLatestV3SyncEnvelope,
  type AmexSyncEnvelope,
} from "../sync-contract";

const scanId = "22222222-2222-4222-8222-222222222222";
const cardId = "11111111-1111-4111-8111-111111111111";
const finishedAt = "2026-07-15T12:00:00.000Z";

function envelope(): AmexSyncEnvelope {
  return parseAmexSyncEnvelope({
    envelopeVersion: "amex-sync-envelope/3",
    observationContractVersion: "amex-benefits/3",
    scanId,
    scanFinishedAt: finishedAt,
    cards: [{
      sourceLocalCardId: cardId,
      providerProductName: "American Express Platinum Card",
      productKey: "american-express-platinum-card",
      endingDigits: "12345",
      observedAt: "2026-07-15T11:59:00.000Z",
      parserVersion: "amex-api-us/3.0.0",
      rows: [{
        providerTitle: "Resy Credit",
        providerCategory: "usage",
        sourceCreditKey: "american-express-platinum-card:resy",
        creditFamilyKey: "american-express-platinum-card:resy",
        sourcePeriod: { kind: "calendar_date_range", startDate: "2026-07-01", endDate: "2026-09-30", timeZone: "UTC" },
        enrollmentState: "enrolled",
        completionState: "incomplete",
        earnedOrUsed: { value: "25.00", unit: "USD", currency: "USD" },
        targetOrLimit: { value: "100.00", unit: "USD", currency: "USD" },
      }],
    }],
    exclusions: [],
  });
}

function benefit(
  title = "$400 Resy Credit",
  benefitKey = "benefit-1234567890abcdef",
): NormalizedBenefitObservationV3 {
  return {
    benefitKey,
    title,
    category: { state: "observed", value: "usage" },
    activityKind: "credit_usage",
    enrollmentState: { state: "observed", value: "enrolled" },
    trackerState: { state: "observed", value: "in_progress" },
    completionState: { state: "observed", value: "incomplete" },
    earnedOrUsed: { state: "observed", value: { value: "25.00", unit: "USD", currency: "USD" } },
    targetOrLimit: { state: "observed", value: { value: "100.00", unit: "USD", currency: "USD" } },
    remaining: { state: "observed", value: { value: "75.00", unit: "USD", currency: "USD" } },
    period: { state: "observed", value: "Synthetic quarter" },
    sourcePeriod: { state: "observed", value: {
      kind: "calendar_date_range",
      startDate: "2026-07-01",
      endDate: "2026-09-30",
      timeZone: "UTC",
    } },
    confidence: "high",
    issueCodes: [],
  };
}

function v3Store(productName = "American Express Platinum Card"): StoreEnvelopeV1 {
  const observedAt = "2026-07-15T11:59:00.000Z";
  return {
    schemaVersion: 1,
    revision: 1,
    updatedAt: finishedAt,
    cards: {
      [cardId]: {
        localCardId: cardId,
        identity: { sourceFingerprint: "a".repeat(64), productName, endingDigits: "12345" },
        latest: {
          contractVersion: "amex-benefits/3",
          issuer: "american_express_us",
          localCardId: cardId,
          productName,
          endingDigits: "12345",
          observedAt,
          parserVersion: "amex-api-us/3.0.0",
          scanId,
          completeness: "complete",
          issueCodes: [],
          benefits: [benefit()],
        },
        freshness: "current",
        completeness: "complete",
        observedAt,
        lastAttemptAt: observedAt,
        error: null,
      },
    },
    lastScan: {
      scanId,
      startedAt: "2026-07-15T11:58:00.000Z",
      finishedAt,
      status: "complete",
      discoveredCardCount: 1,
      attemptedCardCount: 1,
      unknownAccountVariantCount: 0,
      cards: [{ localCardId: cardId, result: "complete", issueCode: null }],
      visibleContext: "unchanged",
    },
  };
}

describe("Amex sync transport contract", () => {
  it("canonicalizes keys and produces a stable envelope digest", async () => {
    const value = envelope();
    expect(canonicalJson({ z: 1, a: { y: 2, x: 3 } })).toBe('{"a":{"x":3,"y":2},"z":1}');
    await expect(digestAmexSyncEnvelope(value)).resolves.toMatch(/^[a-f0-9]{64}$/);
    await expect(digestAmexSyncEnvelope({ ...value })).resolves.toBe(await digestAmexSyncEnvelope(value));
  });

  it("requires V3 transport over V3 observations and rejects forbidden or invalid transport", () => {
    const value = envelope();
    expect(value).toMatchObject({
      envelopeVersion: "amex-sync-envelope/3",
      observationContractVersion: "amex-benefits/3",
    });
    expect(() => parseAmexSyncEnvelope({ ...value, sourceFingerprint: "a".repeat(64) })).toThrow("forbidden field");
    expect(() => parseAmexSyncEnvelope({ ...value, extra: true })).toThrow();
    expect(() => parseAmexSyncEnvelope({ ...value, envelopeVersion: "amex-sync-envelope/1" })).toThrow();
    expect(() => parseAmexSyncEnvelope({ ...value, observationContractVersion: "amex-benefits/2" })).toThrow();
    expect(() => parseAmexSyncEnvelope({ ...value, cards: [value.cards[0], value.cards[0]] })).toThrow("unique");
    expect(() => parseAmexSyncEnvelope({
      ...value,
      cards: [{ ...value.cards[0], observedAt: "2026-07-15T12:00:00.001Z" }],
    })).toThrow("newer than its completed scan");
    expect(() => parseAmexSyncEnvelope({
      ...value,
      cards: [{ ...value.cards[0], parserVersion: "amex-api-us/2.0.2" }],
    })).toThrow();
    const huge = { ...value, cards: [{ ...value.cards[0], parserVersion: "x".repeat(AMEX_SYNC_MAX_BYTES) }] };
    expect(() => parseAmexSyncEnvelope(huge)).toThrow();
  });

  it("projects destination authority only from exact approved product-title pairs", () => {
    const projected = projectLatestV3SyncEnvelope(v3Store());
    expect(projected.reason).toBe("ready");
    expect(projected.envelope?.cards[0]).toMatchObject({
      sourceLocalCardId: cardId,
      productKey: "american-express-platinum-card",
      parserVersion: "amex-api-us/3.0.0",
      rows: [{ creditFamilyKey: "american-express-platinum-card:resy" }],
    });

    for (const [productName, title] of [
      ["Hilton Honors Card", "$400 Resy Credit"],
      ["Delta SkyMiles Gold Business Card", "$150 Delta Stays Credit"],
      ["American Express Platinum Card Extra", "$400 Resy Credit"],
    ]) {
      const store = v3Store(productName);
      const latest = store.cards[cardId].latest;
      if (!latest || latest.contractVersion !== "amex-benefits/3") throw new Error("Expected V3 fixture.");
      latest.benefits = [benefit(title)];
      expect(projectLatestV3SyncEnvelope(store)).toMatchObject({ envelope: null, reason: "no_complete_cards" });
    }
  });

  it.each([
    ["American Express Platinum Card", "$219 CLEAR+ Credit", "clear-plus"],
    ["American Express Platinum Card", "$300 Equinox Credit", "equinox"],
    ["American Express Business Platinum Card", "$300 ChatGPT Business Credit", "chatgpt-business"],
  ])("includes the annual credit %s %s", (productName, title, family) => {
    const store = v3Store(productName);
    const latest = store.cards[cardId].latest!;
    if (latest.contractVersion !== "amex-benefits/3") throw new Error("Expected V3");
    latest.benefits = [{ ...benefit(title), sourcePeriod: { state: "observed", value: {
      kind: "calendar_date_range", startDate: "2026-01-01", endDate: "2026-12-31", timeZone: "UTC",
    } } }];
    const projected = projectLatestV3SyncEnvelope(store);
    expect(projected.envelope?.cards[0].rows[0].creditFamilyKey.endsWith(`:${family}`)).toBe(true);
    expect(projected.coverage).toMatchObject({ totalBenefits: 1, readyBenefits: 1, excludedBenefits: 0 });
  });

  it("excludes colliding source benefits without suppressing another unambiguous benefit on the card", () => {
    const store = v3Store();
    const latest = store.cards[cardId].latest;
    if (!latest || latest.contractVersion !== "amex-benefits/3") throw new Error("Expected V3 fixture.");
    latest.benefits = [
      benefit("Resy Credit", "benefit-aaaaaaaaaaaaaaaa"),
      benefit("$400 Resy Credit", "benefit-bbbbbbbbbbbbbbbb"),
      benefit("$300 lululemon Credit", "benefit-cccccccccccccccc"),
    ];

    const projected = projectLatestV3SyncEnvelope(store);
    expect(projected.reason).toBe("ready");
    expect(projected.envelope?.cards).toEqual([
      expect.objectContaining({
        sourceLocalCardId: cardId,
        rows: [expect.objectContaining({
          sourceCreditKey: "american-express-platinum-card:lululemon",
        })],
      }),
    ]);
    expect(projected.envelope?.exclusions).toContainEqual({ reason: "source_mapping_ambiguous", count: 2 });
  });

  it("requires the latest complete current-parser successful V3 scan", () => {
    const partial = v3Store();
    partial.cards[cardId].completeness = "partial";
    partial.cards[cardId].latest!.completeness = "partial";
    expect(projectLatestV3SyncEnvelope(partial)).toMatchObject({ envelope: null, reason: "no_complete_cards" });

    const older = v3Store();
    if (older.cards[cardId].latest?.contractVersion !== "amex-benefits/3") throw new Error("Expected V3 fixture.");
    older.cards[cardId].latest.scanId = "44444444-4444-4444-8444-444444444444";
    expect(projectLatestV3SyncEnvelope(older)).toMatchObject({ envelope: null, reason: "no_complete_cards" });

    const v1 = v3Store();
    const latest = v1.cards[cardId].latest!;
    v1.cards[cardId].latest = {
      contractVersion: "amex-benefits/1",
      issuer: "american_express_us",
      localCardId: latest.localCardId,
      productName: latest.productName,
      endingDigits: latest.endingDigits,
      observedAt: latest.observedAt,
      parserVersion: "fixture/1",
      completeness: latest.completeness,
      issueCodes: latest.issueCodes,
      benefits: [],
    };
    expect(projectLatestV3SyncEnvelope(v1)).toMatchObject({ envelope: null, reason: "no_complete_cards" });

    const noSummary = v3Store();
    noSummary.lastScan = null;
    expect(projectLatestV3SyncEnvelope(noSummary)).toMatchObject({ envelope: null, reason: "fresh_v3_scan_required" });
  });

  it("accounts for every benefit, including unsupported and non-usage benefits", () => {
    const store = v3Store();
    const latest = store.cards[cardId].latest!;
    if (latest.contractVersion !== "amex-benefits/3") throw new Error("Expected V3");
    latest.benefits.push(benefit("Unlisted widget credit", "unmapped"), {
      ...benefit("Membership", "membership"), category: { state: "observed", value: "enrollment" },
    });
    const projection = projectLatestV3SyncEnvelope(store);
    expect(projection.coverage).toMatchObject({ totalBenefits: 3, readyBenefits: 1, excludedBenefits: 2 });
    expect(projection.coverage.issues.map((issue) => issue.reason)).toEqual(["unmapped", "not_usage"]);
    expect(projection.envelope?.exclusions.reduce((total, item) => total + item.count, 0)).toBe(2);
    expect(projection.coverage.readyBenefits + projection.coverage.excludedBenefits).toBe(projection.coverage.totalBenefits);
  });

  it("keeps canceled history and unavailable cards separate from benefit counts", () => {
    const store = v3Store();
    const record = store.cards[cardId];
    store.cards.canceled = { ...record, error: { code: "account_canceled", message: "Canceled" } };
    store.cards.unavailable = { ...record, latest: null };
    expect(projectLatestV3SyncEnvelope(store).coverage).toMatchObject({
      totalBenefits: 1, readyBenefits: 1, excludedBenefits: 0, canceledCards: 1, unavailableCards: 1,
    });
  });

  it("retains issue details when nothing can be handed off", () => {
    const store = v3Store();
    store.cards[cardId].completeness = "partial";
    const projection = projectLatestV3SyncEnvelope(store);
    expect(projection.envelope).toBeNull();
    expect(projection.coverage).toMatchObject({ totalBenefits: 1, readyBenefits: 0, excludedBenefits: 1 });
    expect(projection.coverage.issues[0].reason).toBe("partial");
  });

  it("uses the injected time for the exact 30-minute freshness boundary", () => {
    const value = envelope();
    expect(isSyncEnvelopeFresh(value, new Date("2026-07-15T12:30:00.000Z"))).toBe(true);
    expect(isSyncEnvelopeFresh(value, new Date("2026-07-15T12:30:00.001Z"))).toBe(false);
    expect(isSyncEnvelopeFresh(value, new Date("2026-07-15T11:58:59.999Z"))).toBe(false);
  });
});
