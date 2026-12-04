// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { fireEvent, waitFor } from "@testing-library/react";
import type {
  NormalizedBenefitObservationV1,
  NormalizedBenefitObservationV2,
  NormalizedBenefitObservationV3,
  StoreEnvelopeV1,
} from "@/lib/amex-benefit-reader/contract";
import { createEmptyStore, mergeCardAttempt, mergeScanSummary } from "@/lib/amex-benefit-reader/storage-policy";
import { AmexBenefitReaderPanel, deriveBenefitUsageState, formatAmexSourcePeriod } from "../panel";

const now = "2026-07-15T12:00:00.000Z";
const cardOneId = "11111111-1111-4111-8111-111111111111";
const cardTwoId = "22222222-2222-4222-8222-222222222222";

function shadow(): ShadowRoot {
  return document.getElementById("perks-reminder-amex-reader")!.shadowRoot!;
}

function button(name: string): HTMLButtonElement {
  return Array.from(shadow().querySelectorAll("button")).find((item) => item.textContent === name) as HTMLButtonElement;
}

function benefit(overrides: Partial<NormalizedBenefitObservationV1> = {}): NormalizedBenefitObservationV1 {
  return {
    benefitKey: "benefit-1234567890abcdef",
    title: "Synthetic benefit",
    category: { state: "observed", value: "usage" },
    activityKind: "spend_progress",
    enrollmentState: { state: "not_exposed" },
    trackerState: { state: "observed", value: "not_started" },
    completionState: { state: "observed", value: "incomplete" },
    earnedOrUsed: { state: "not_exposed" },
    targetOrLimit: { state: "not_exposed" },
    remaining: { state: "not_exposed" },
    period: { state: "not_exposed" },
    confidence: "high",
    issueCodes: [],
    ...overrides,
  };
}

function v3Benefit(title: string, benefitKey: string): NormalizedBenefitObservationV3 {
  return {
    ...benefit(),
    benefitKey,
    title,
    activityKind: "credit_usage",
    sourcePeriod: { state: "not_exposed" },
  };
}

function addCard(
  store: StoreEnvelopeV1,
  input: {
    localCardId?: string;
    productName?: string;
    endingDigits?: string;
    benefits?: NormalizedBenefitObservationV1[];
    disposition?: "complete" | "partial";
    issueCodes?: NormalizedBenefitObservationV1["issueCodes"];
  } = {},
): StoreEnvelopeV1 {
  const localCardId = input.localCardId ?? cardOneId;
  const productName = input.productName ?? "Synthetic Card";
  const endingDigits = input.endingDigits ?? "1234";
  const disposition = input.disposition ?? "complete";
  return mergeCardAttempt(store, {
    disposition,
    identity: {
      localCardId,
      sourceFingerprint: localCardId === cardOneId ? "a".repeat(64) : "b".repeat(64),
      productName,
      endingDigits,
    },
    attemptedAt: now,
    observation: {
      contractVersion: "amex-benefits/1",
      issuer: "american_express_us",
      localCardId,
      productName,
      endingDigits,
      observedAt: now,
      parserVersion: "fixture/1",
      completeness: disposition,
      issueCodes: input.issueCodes ?? [],
      benefits: input.benefits ?? [],
    },
  }).store;
}

function withLatestScan(store: StoreEnvelopeV1): StoreEnvelopeV1 {
  const cards = Object.values(store.cards).map((record) => ({
    localCardId: record.localCardId,
    result: record.completeness === "failed" ? "failed" as const : record.completeness,
    issueCode: record.error?.code ?? record.latest?.issueCodes[0] ?? null,
  }));
  return mergeScanSummary(store, {
    startedAt: now,
    finishedAt: "2026-07-15T12:01:00.000Z",
    status: cards.some((card) => card.result !== "complete") ? "partial" : "complete",
    discoveredCardCount: cards.length,
    attemptedCardCount: cards.length,
    unknownAccountVariantCount: 0,
    cards,
    visibleContext: "unchanged",
  });
}

describe("Amex reader side panel", () => {
  beforeEach(() => {
    document.getElementById("perks-reminder-amex-reader")?.remove();
    jest.restoreAllMocks();
  });

  it("searches card and benefit names while preserving typing focus and filter counts", () => {
    const store = addCard(createEmptyStore(now), { benefits: [
      benefit({ title: "Dining credit" }),
      benefit({ title: "Hotel credit", benefitKey: "benefit-hotel-12345678", completionState: { state: "observed", value: "complete" } }),
    ] });
    new AmexBenefitReaderPanel(store, { startScan: jest.fn(), cancelScan: jest.fn(), clearData: jest.fn() });
    const search = shadow().querySelector<HTMLInputElement>(".search")!;
    search.focus();
    fireEvent.input(search, { target: { value: "1234 hotel" } });
    expect(shadow().activeElement).toBe(shadow().querySelector(".search"));
    expect(button("Remaining 0")).toBeDefined();
    expect(button("Used 1")).toBeDefined();
    fireEvent.click(button("Used 1"));
    expect(shadow().querySelectorAll(".benefit-card")).toHaveLength(1);
    expect(shadow().querySelector(".benefit-card")?.textContent).toContain("Hotel credit");
    fireEvent.click(button("Clear"));
    expect(shadow().querySelector<HTMLInputElement>(".search")?.value).toBe("");
    expect(button("Remaining 1")).toBeDefined();
  });

  it("leaves refresh available after an unexpected failure", async () => {
    const startScan = jest.fn().mockRejectedValue(new Error("fixture"));
    new AmexBenefitReaderPanel(createEmptyStore(now), { startScan, cancelScan: jest.fn(), clearData: jest.fn() });
    fireEvent.click(button("Refresh"));
    await waitFor(() => expect(button("Refresh")).toBeEnabled());
    expect(shadow().querySelector('[role="alert"]')).toHaveTextContent("Couldn’t refresh. Try again.");
  });

  it("shows where to continue after opening sync", async () => {
    const syncReviewed = jest.fn(async () => undefined);
    new AmexBenefitReaderPanel(withLatestScan(addCard(createEmptyStore(now))), {
      startScan: jest.fn(), cancelScan: jest.fn(), clearData: jest.fn(), syncReviewed,
    });
    fireEvent.click(button("Sync to Perks Reminder"));
    await waitFor(() => expect(shadow().querySelector('.sync-message')).toHaveTextContent("Continue in the Perks Reminder tab"));
    expect(syncReviewed).toHaveBeenCalledTimes(1);
  });

  it("keeps canceled-card history separate from current benefit totals", () => {
    let store = addCard(createEmptyStore(now), { benefits: [benefit()] });
    store = addCard(store, { localCardId: cardTwoId, endingDigits: "5678", benefits: [benefit()] });
    store = mergeCardAttempt(store, {
      disposition: "failed", identity: { localCardId: cardTwoId, ...store.cards[cardTwoId].identity },
      attemptedAt: now, errorCode: "account_canceled",
    }).store;
    new AmexBenefitReaderPanel(store, { startScan: jest.fn(), cancelScan: jest.fn(), clearData: jest.fn() });
    expect(button("Remaining 1")).toBeDefined();
    expect(button("Remaining 2")).toBeUndefined();
    expect(shadow().querySelector('.canceled-cards')?.textContent).toContain("Canceled cards (1)");
    expect(shadow().querySelector('.canceled-cards')?.textContent).toContain("Synthetic benefit");
  });

  it("mounts the local-only reader without scanning automatically", () => {
    const startScan = jest.fn(async () => undefined);
    new AmexBenefitReaderPanel(createEmptyStore(now), {
      startScan,
      cancelScan: jest.fn(),
      clearData: jest.fn(async () => undefined),
    });

    expect(shadow().textContent).toContain("Amex benefits");
    expect(shadow().textContent).not.toMatch(/read.only|normalized|local reader|safe step/i);
    expect(shadow().textContent).toContain("Your benefits will appear here");
    expect(button("Refresh")).toBeEnabled();
    expect(startScan).not.toHaveBeenCalled();
    expect(shadow().querySelector('[role="progressbar"]')).toBeNull();
  });

  it("preserves benefit rows and focused search during progress-only updates", () => {
    const panel = new AmexBenefitReaderPanel(addCard(createEmptyStore(now), { benefits: [benefit()] }), {
      startScan: async () => undefined, cancelScan: () => undefined, clearData: async () => undefined,
    });
    panel.report({ type: "started" });
    const search = shadow().querySelector<HTMLInputElement>(".search")!;
    const row = shadow().querySelector(".benefit-card");
    search.focus();
    search.value = "synthetic";
    search.setSelectionRange(2, 4);
    panel.report({ type: "discovered", cardCount: 8, unknownEntryCount: 0 });
    panel.report({ type: "card", cardIndex: 1, cardCount: 8, productName: "Synthetic", endingDigits: "12345", phase: "normalizing" });
    expect(shadow().querySelector(".search")).toBe(search);
    expect(shadow().querySelector(".benefit-card")).toBe(row);
    expect(shadow().activeElement).toBe(search);
    expect([search.selectionStart, search.selectionEnd]).toEqual([2, 4]);
    expect(shadow().querySelector(".scan-progress")).toHaveAttribute("max", "8");
    expect(shadow().querySelector(".scan-status")).toHaveTextContent("0 of 8 cards checked");
    panel.report({ type: "verifying_context" });
    expect(shadow().querySelector(".scan-progress")).toHaveAttribute("value", "8");
    expect(shadow().querySelector(".scan-status")).toHaveTextContent("Finishing up");
  });

  it("uses a collapsed launcher off primary routes without starting work", () => {
    const startScan = jest.fn(async () => undefined);
    new AmexBenefitReaderPanel(createEmptyStore(now), {
      startScan,
      cancelScan: jest.fn(),
      clearData: jest.fn(async () => undefined),
    }, { initiallyCollapsed: true });

    expect(button("Benefits")).toHaveAccessibleName("Open Perks Reminder Amex benefit reader");
    expect(shadow().querySelector("#pr-reader-panel")).toBeNull();
    fireEvent.click(button("Benefits"));
    expect(button("−")).toHaveAccessibleName("Collapse Perks Reminder Amex benefit reader");
    expect(button("Refresh")).toBeEnabled();
    expect(startScan).not.toHaveBeenCalled();
  });

  it("keeps an automatic refresh collapsed and allows hiding an active scan", async () => {
    const panel = new AmexBenefitReaderPanel(createEmptyStore(now), {
      startScan: async () => undefined,
      cancelScan: jest.fn(),
      clearData: async () => undefined,
    }, { initiallyCollapsed: true });
    await panel.start({ reveal: false });
    panel.report({ type: "started" });
    expect(shadow().querySelector("#pr-reader-panel")).toBeNull();
    expect(shadow().querySelector(".launcher-busy")).not.toBeNull();
    fireEvent.click(button("Benefits"));
    expect(button("Cancel")).toBeEnabled();
    fireEvent.click(button("−"));
    expect(shadow().querySelector("#pr-reader-panel")).toBeNull();
    expect(panel.isBusy).toBe(true);
  });

  it("keeps saved and newly committed benefits browsable during refresh", async () => {
    let release!: () => void;
    const startScan = jest.fn(() => new Promise<void>((resolve) => { release = resolve; }));
    const cancelScan = jest.fn();
    const stored = addCard(createEmptyStore(now), {
      benefits: [benefit({ title: "Stored benefit before scan" })],
    });
    const committedStore = addCard(createEmptyStore(now), {
      localCardId: cardTwoId,
      productName: "Committed Card",
      endingDigits: "56789",
      benefits: [benefit({ benefitKey: "benefit-committed-123456", title: "Committed benefit during scan" })],
    });
    const panel = new AmexBenefitReaderPanel(stored, { startScan, cancelScan, clearData: jest.fn(async () => undefined) });

    fireEvent.click(button("Refresh"));
    await waitFor(() => expect(startScan).toHaveBeenCalledTimes(1));
    panel.report({ type: "started" });
    panel.report({ type: "discovered", cardCount: 2, unknownEntryCount: 1 });
    panel.report({
      type: "card",
      cardIndex: 1,
      cardCount: 2,
      productName: "Committed Card",
      endingDigits: "56789",
      phase: "trackers",
    });
    panel.report({
      type: "card_committed",
      record: committedStore.cards[cardTwoId],
      conflictDiagnostics: [],
      conflictDetails: { details: [], totalCount: 0, truncated: false },
    });

    const progress = shadow().querySelector("progress");
    expect(progress).toHaveAccessibleName("Scan progress");
    expect(progress).toHaveAttribute("max", "2");
    expect(progress).toHaveAttribute("value", "1");
    expect(progress).toHaveAttribute("aria-valuetext", "1 of 2 cards checked");
    expect(shadow().querySelector('[role="status"]')).toHaveTextContent("1 of 2 cards checked");
    expect(button("Cancel")).toBeEnabled();
    expect(shadow().querySelector(".card-group")).not.toBeNull();
    expect(shadow().querySelector(".filters")).not.toBeNull();
    expect(shadow().textContent).toContain("Stored benefit before scan");
    expect(shadow().textContent).toContain("Committed benefit during scan");
    expect(button("Clear saved benefits")).toBeDisabled();
    const search = shadow().querySelector<HTMLInputElement>(".search")!;
    fireEvent.input(search, { target: { value: "Committed" } });
    expect(shadow().querySelectorAll(".benefit-card")).toHaveLength(1);
    fireEvent.input(shadow().querySelector(".search")!, { target: { value: "" } });
    expect(shadow().textContent).toContain("Settings");
    expect(shadow().textContent).not.toContain("Sync to Perks Reminder");

    panel.report({ type: "finished", summary: withLatestScan(committedStore).lastScan! });
    expect(shadow().querySelector('[role="progressbar"]')).toBeNull();
    expect(button("Refresh")).toBeEnabled();
    expect(shadow().textContent).toContain("Committed benefit during scan");
    expect(shadow().textContent).toContain("Stored benefit before scan");
    release();
  });

  it("keeps benefits visible while cancelling", async () => {
    let release!: () => void;
    const startScan = jest.fn(() => new Promise<void>((resolve) => { release = resolve; }));
    const cancelScan = jest.fn();
    new AmexBenefitReaderPanel(addCard(createEmptyStore(now), { benefits: [benefit()] }), {
      startScan,
      cancelScan,
      clearData: jest.fn(async () => undefined),
    });

    fireEvent.click(button("Refresh"));
    await waitFor(() => expect(startScan).toHaveBeenCalledTimes(1));
    fireEvent.click(button("Cancel"));
    expect(cancelScan).toHaveBeenCalledTimes(1);
    expect(button("Stopping…")).toBeDisabled();
    expect(shadow().querySelector(".card-group")).not.toBeNull();
    expect(shadow().querySelector(".footer")).not.toBeNull();
    release();
  });

  it("keeps saved benefits visible when discovery returns no cards", async () => {
    const startScan = jest.fn(async () => undefined);
    const panel = new AmexBenefitReaderPanel(addCard(createEmptyStore(now), {
      benefits: [benefit({ title: "Stored benefit before zero-card scan" })],
    }), {
      startScan,
      cancelScan: jest.fn(),
      clearData: jest.fn(async () => undefined),
    });

    fireEvent.click(button("Refresh"));
    await waitFor(() => expect(startScan).toHaveBeenCalledTimes(1));
    panel.report({ type: "started" });
    panel.report({ type: "discovered", cardCount: 0, unknownEntryCount: 0 });

    const progress = shadow().querySelector("progress");
    expect(progress).toHaveAccessibleName("Scan progress");
    expect(progress).not.toHaveAttribute("max");
    expect(progress).not.toHaveAttribute("value");
    expect(shadow().querySelector('[role="status"]')).toHaveTextContent("No cards found. Finishing up");
    expect(button("Cancel")).toBeEnabled();
    expect(shadow().textContent).toContain("Stored benefit before zero-card scan");
    expect(shadow().querySelector(".filters")).not.toBeNull();
    expect(shadow().querySelector(".footer")).not.toBeNull();

    await Promise.resolve();
    expect(shadow().querySelector("progress")).not.toBeNull();
    expect(button("Cancel")).toBeEnabled();

    panel.report({ type: "finished", summary: withLatestScan(createEmptyStore(now)).lastScan! });
    expect(shadow().querySelector("progress")).toBeNull();
    expect(button("Refresh")).toBeEnabled();
    expect(shadow().textContent).toContain("Stored benefit before zero-card scan");
  });

  it("does not display scan notes, quality fields, timestamps, or conflict diagnostics after completion", () => {
    const store = withLatestScan(addCard(createEmptyStore(now), {
      disposition: "partial",
      issueCodes: ["benefit_identity_conflict"],
      benefits: [benefit({ title: "Visible credit" })],
    }));
    new AmexBenefitReaderPanel(store, {
      startScan: jest.fn(async () => undefined),
      cancelScan: jest.fn(),
      clearData: jest.fn(async () => undefined),
    });

    expect(shadow().textContent).toContain("Visible credit");
    expect(shadow().textContent).not.toContain("Scan notes");
    expect(shadow().textContent).not.toContain("Data quality");
    expect(shadow().textContent).not.toContain("Partial data");
    expect(shadow().textContent).not.toContain("Observed");
    expect(shadow().textContent).not.toContain("Last attempt");
    expect(shadow().textContent).not.toContain("Parser");
    expect(shadow().textContent).not.toContain("Benefit confidence");
    expect(shadow().textContent).not.toContain("Benefit matching notes");
    expect(shadow().querySelector(".quality-pill")).toBeNull();
    expect(shadow().querySelector(".data-quality")).toBeNull();
    expect(shadow().querySelector('[data-amex-conflict]')).toBeNull();
  });

  it("renders only cards with rows in the active filter", () => {
    const remaining = benefit({ title: "Remaining benefit" });
    const used = benefit({
      benefitKey: "benefit-used-1234567890",
      title: "Used benefit",
      completionState: { state: "observed", value: "complete" },
    });
    let store = addCard(createEmptyStore(now), { benefits: [remaining] });
    store = addCard(store, {
      localCardId: cardTwoId,
      productName: "Used Card",
      endingDigits: "56789",
      benefits: [used],
    });
    new AmexBenefitReaderPanel(withLatestScan(store), {
      startScan: jest.fn(async () => undefined),
      cancelScan: jest.fn(),
      clearData: jest.fn(async () => undefined),
    });

    expect(shadow().querySelectorAll(".card-group")).toHaveLength(1);
    expect(shadow().textContent).toContain("Remaining benefit");
    expect(shadow().textContent).not.toContain("Used Card •••• 56789");
    fireEvent.click(button("Used 1"));
    expect(shadow().querySelectorAll(".card-group")).toHaveLength(1);
    expect(shadow().textContent).toContain("Used Card •••• 56789");
    expect(shadow().textContent).toContain("Used benefit");
    expect(shadow().textContent).not.toContain("Remaining benefit");
  });

  it("renders Morgan and Delta V3 rows while omitting the complete-empty Hilton card shell", () => {
    const hiltonId = "33333333-3333-4333-8333-333333333333";
    const deltaId = "44444444-4444-4444-8444-444444444444";
    const morganTitles = [
      "$200 Airline Fee Credit", "$219 CLEAR+ Credit", "$300 Equinox Credit",
      "$300 lululemon Credit", "$400 Resy Credit", "Digital Entertainment Credit",
      "Hotel Credit", "Saks Fifth Avenue Credit", "Uber Cash", "Walmart+ Credit",
    ];
    let store = addCard(createEmptyStore(now), {
      productName: "Morgan Stanley Platinum",
      benefits: [],
    });
    store = addCard(store, {
      localCardId: hiltonId,
      productName: "Hilton Honors Card",
      endingDigits: "5678",
      benefits: [],
    });
    store = addCard(store, {
      localCardId: deltaId,
      productName: "Delta SkyMiles Gold Business Card",
      endingDigits: "9999",
      benefits: [],
    });
    const setV3 = (localCardId: string, benefits: NormalizedBenefitObservationV3[]): void => {
      const latest = store.cards[localCardId].latest;
      if (!latest) throw new Error("Expected a synthetic observation.");
      store.cards[localCardId].latest = {
        ...latest,
        issuer: "american_express_us",
        contractVersion: "amex-benefits/3",
        parserVersion: "amex-api-us/3.0.0",
        scanId: "99999999-9999-4999-8999-999999999999",
        benefits,
      };
    };
    setV3(cardOneId, morganTitles.map((title, index) =>
      v3Benefit(title, `benefit-morgan-${String(index).padStart(16, "0")}`)));
    setV3(hiltonId, []);
    setV3(deltaId, [v3Benefit("$150 Delta Stays Credit", "benefit-delta-stays-0001")]);

    new AmexBenefitReaderPanel(withLatestScan(store), {
      startScan: jest.fn(async () => undefined),
      cancelScan: jest.fn(),
      clearData: jest.fn(async () => undefined),
    });

    expect(shadow().querySelectorAll(".card-group")).toHaveLength(2);
    expect(shadow().querySelectorAll(".benefit-card")).toHaveLength(11);
    expect(shadow().textContent).toContain("$219 CLEAR+ Credit");
    expect(shadow().textContent).toContain("$300 Equinox Credit");
    expect(shadow().textContent).toContain("$150 Delta Stays Credit");
    expect(shadow().textContent).not.toContain("Hilton Honors Card");
    expect(JSON.stringify(store)).not.toMatch(/productKey|creditFamilyKey/);
  });

  it("formats structured periods and suppresses raw provider tokens when a V2 range is observed", () => {
    const sourcePeriod: NormalizedBenefitObservationV2["sourcePeriod"] = {
      state: "observed",
      value: {
        kind: "calendar_date_range",
        startDate: "2026-07-01",
        endDate: "2026-09-30",
        timeZone: "UTC",
      },
    };
    const v2Benefit: NormalizedBenefitObservationV2 = {
      ...benefit({ period: { state: "observed", value: "QuarterYear" } }),
      creditFamilyKey: "american-express-platinum-card:resy",
      sourcePeriod,
    };
    const store = addCard(createEmptyStore(now), { benefits: [benefit({ period: { state: "observed", value: "QuarterYear" } })] });
    const latest = store.cards[cardOneId].latest;
    if (!latest) throw new Error("Expected a synthetic observation.");
    store.cards[cardOneId].latest = {
      ...latest,
      issuer: "american_express_us",
      contractVersion: "amex-benefits/2",
      scanId: "99999999-9999-4999-8999-999999999999",
      productKey: "american-express-platinum-card",
      benefits: [v2Benefit],
    };
    new AmexBenefitReaderPanel(withLatestScan(store), {
      startScan: jest.fn(async () => undefined),
      cancelScan: jest.fn(),
      clearData: jest.fn(async () => undefined),
    });

    expect(shadow().textContent).toContain("Jul–Sep 2026");
    expect(shadow().textContent).not.toContain("QuarterYear");
    const period = (startDate: string, endDate: string) => ({ kind: "calendar_date_range" as const, startDate, endDate, timeZone: "UTC" as const });
    expect(formatAmexSourcePeriod(period("2026-01-01", "2026-12-31"))).toBe("2026");
    expect(formatAmexSourcePeriod(period("2026-07-01", "2026-12-31"))).toBe("Jul–Dec 2026");
  });

  it("derives truthful usage states without conflating them with observation quality", () => {
    const quantity = (value: string) => ({ value, unit: "USD" as const, currency: "USD" as const });
    expect(deriveBenefitUsageState(benefit({ enrollmentState: { state: "observed", value: "required" } })).label).toBe("Enrollment required");
    expect(deriveBenefitUsageState(benefit({ completionState: { state: "observed", value: "complete" } })).label).toBe("Used");
    expect(deriveBenefitUsageState(benefit({
      trackerState: { state: "observed", value: "in_progress" },
      earnedOrUsed: { state: "observed", value: quantity("0") },
      targetOrLimit: { state: "observed", value: quantity("100") },
    })).label).toBe("Not used");
    expect(deriveBenefitUsageState(benefit({ trackerState: { state: "observed", value: "in_progress" } })).label).toBe("Partially used");
    expect(deriveBenefitUsageState(benefit({ trackerState: { state: "not_exposed" }, completionState: { state: "not_exposed" } })).label).toBe("Status unavailable");
  });

  it("requires confirmation before clearing local data without starting a scan", async () => {
    const clearData = jest.fn(async () => undefined);
    jest.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    new AmexBenefitReaderPanel(createEmptyStore(now), {
      startScan: jest.fn(async () => undefined),
      cancelScan: jest.fn(),
      clearData,
    });

    fireEvent.click(button("Clear saved benefits"));
    expect(clearData).not.toHaveBeenCalled();
    fireEvent.click(button("Clear saved benefits"));
    await waitFor(() => expect(clearData).toHaveBeenCalledTimes(1));
    expect(shadow().textContent).toContain("Your benefits will appear here");
  });
});
