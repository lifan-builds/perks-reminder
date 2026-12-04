// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { webcrypto } from "node:crypto";
import type { StoreEnvelopeV1 } from "@/lib/amex-benefit-reader/contract";
import {
  CHASE_CARD_FINGERPRINT_DOMAIN,
  fingerprintCardToken,
} from "@/lib/amex-benefit-reader/identity";
import {
  createEmptyStore,
  mergeCardAttempt,
  mergeScanSummary,
} from "@/lib/amex-benefit-reader/storage-policy";
import { ChaseBenefitCollector } from "../chase-collector";
import { ChaseBenefitScanEngine } from "../scan-engine";
import {
  CHASE_SYNC_ENVELOPE_VERSION,
  digestChaseSyncEnvelope,
  projectLatestChaseSyncEnvelope,
} from "../sync-contract";
import {
  CHASE_SYNC_MAILBOX_KEY,
  createChaseSyncMailbox,
  loadChaseSyncMailbox,
  mountChaseSyncHandoffBridge,
  PRODUCTION_CHASE_SYNC_HANDOFF_TARGET,
  storeChaseSyncMailbox,
} from "../sync-mailbox";

const cryptoImpl = webcrypto as unknown as Crypto;

describe("Chase scan engine, sync envelope projection, & handoff mailbox", () => {
  it("domain-separates Chase card fingerprints from AMEX fingerprints", async () => {
    const secret = "a".repeat(64);
    const amexFp = await fingerprintCardToken(secret, "token-1", cryptoImpl);
    const chaseFp = await fingerprintCardToken(secret, "token-1", cryptoImpl, CHASE_CARD_FINGERPRINT_DOMAIN);
    expect(chaseFp).toMatch(/^[a-f0-9]{64}$/);
    expect(chaseFp).not.toBe(amexFp);
  });

  it("scans Chase cards, keeps Chase Offers local-only in coverage, and projects recurring credits into chase-sync-envelope/1", async () => {
    const scanNow = new Date("2026-12-04T15:00:00.000Z");
    const doc = document.implementation.createHTMLDocument("Chase");
    doc.body.innerHTML = `
      <section data-testid="card-benefits-section" data-card-name="Chase Sapphire Reserve" data-ending-digits="4821">
        <article data-testid="benefit-tracker-card">
          <h3>$300 Annual Travel Credit</h3>
          <p>$150 of $300 used · Jan 1, 2026 - Dec 31, 2026</p>
        </article>
        <article data-testid="chase-offer-tile">
          <h4>10% back at Blue Bottle Coffee</h4>
          <p>Added to card · Expires Dec 31, 2026</p>
        </article>
      </section>
    `;

    let persisted: StoreEnvelopeV1 = createEmptyStore(scanNow.toISOString());
    const collector = new ChaseBenefitCollector({
      root: doc,
      location: {
        origin: "https://secure.chase.com",
        protocol: "https:",
        hostname: "secure.chase.com",
        pathname: "/web/auth/dashboard",
        hash: "#/dashboard/cardBenefits",
      },
    });
    const engine = new ChaseBenefitScanEngine(
      collector,
      {
        capture: () => ({ route: "/web/auth/dashboard#/dashboard/cardBenefits", selectedCardDisplayFingerprint: null }),
        verifyUnchanged: () => true,
      },
      {
        load: async () => persisted,
        commitCard: async (result, checkpoint) => {
          const merged = mergeCardAttempt(persisted, result);
          persisted = checkpoint ? mergeScanSummary(merged.store, checkpoint) : merged.store;
          return merged.record;
        },
        recordScanSummary: async (summary) => {
          persisted = mergeScanSummary(persisted, summary);
        },
        clear: async () => {
          persisted = createEmptyStore(scanNow.toISOString());
        },
      },
      {
        prepareCard: async (input) => ({
          sourceFingerprint: await fingerprintCardToken("b".repeat(64), input.rawAccountToken, cryptoImpl, CHASE_CARD_FINGERPRINT_DOMAIN),
          productName: input.productName,
          endingDigits: input.endingDigits,
        }),
      },
      { report: () => undefined },
      { now: () => scanNow },
    );

    const summary = await engine.scanAllCards();
    expect(summary.status).toBe("complete");

    const projected = projectLatestChaseSyncEnvelope(persisted);
    expect(projected.reason).toBe("ready");
    expect(projected.coverage).toMatchObject({
      totalBenefits: 2,
      readyBenefits: 1,
      excludedBenefits: 1,
    });
    expect(projected.envelope?.envelopeVersion).toBe(CHASE_SYNC_ENVELOPE_VERSION);
    expect(projected.envelope?.cards).toHaveLength(1);
    expect(projected.envelope?.cards[0]).toMatchObject({
      productKey: "chase-sapphire-reserve",
      endingDigits: "4821",
    });
    expect(projected.envelope?.cards[0].rows[0]).toMatchObject({
      creditFamilyKey: "chase-sapphire-reserve:travel",
      earnedOrUsed: { value: "150.00", unit: "USD", currency: "USD" },
    });
    expect(projected.envelope?.exclusions).toContainEqual({ reason: "local_offer_only", count: 1 });
  });

  it("delivers and consumes a one-time Chase sync mailbox over postMessage", async () => {
    const recentScan = new Date(Date.now() - 60_000);
    const memory = new Map<string, unknown>();
    const storage = {
      getValue: async (key: string, fallback: unknown = null) => (memory.has(key) ? memory.get(key) : fallback),
      setValue: async (key: string, value: unknown) => { memory.set(key, value); },
      deleteValue: async (key: string) => { memory.delete(key); },
    };

    const envelope = {
      envelopeVersion: "chase-sync-envelope/1" as const,
      observationContractVersion: "chase-benefits/1" as const,
      scanId: "22222222-2222-4222-8222-222222222222",
      scanFinishedAt: recentScan.toISOString(),
      cards: [{
        sourceLocalCardId: "11111111-1111-4111-8111-111111111111",
        providerProductName: "Chase Sapphire Preferred",
        productKey: "chase-sapphire-preferred" as const,
        endingDigits: "9104",
        observedAt: recentScan.toISOString(),
        parserVersion: "chase-reader-us/2.0.0" as const,
        rows: [{
          providerTitle: "$100 Annual Chase Travel Hotel Credit",
          providerCategory: "usage" as const,
          sourceCreditKey: "chase-sapphire-preferred:hotel",
          creditFamilyKey: "chase-sapphire-preferred:hotel",
          sourcePeriod: {
            kind: "calendar_date_range" as const,
            startDate: "2026-01-01",
            endDate: "2026-12-31",
            timeZone: "UTC" as const,
          },
          enrollmentState: "not_required" as const,
          completionState: "complete" as const,
          earnedOrUsed: { value: "100.00", unit: "USD" as const, currency: "USD" as const },
          targetOrLimit: { value: "100.00", unit: "USD" as const, currency: "USD" as const },
        }],
      }],
      exclusions: [],
    };

    const mailbox = await createChaseSyncMailbox(envelope, recentScan);
    await storeChaseSyncMailbox(storage, mailbox, recentScan);
    const loaded = await loadChaseSyncMailbox(storage, mailbox.transferId, recentScan);
    expect(loaded.digest).toBe(await digestChaseSyncEnvelope(envelope));

    const sentMessages: Array<{ data: unknown; targetOrigin: string }> = [];
    const listeners = new Set<(event: MessageEvent<unknown>) => void>();
    const fakeWindow = {
      addEventListener: (_type: string, fn: (event: MessageEvent<unknown>) => void) => listeners.add(fn),
      removeEventListener: (_type: string, fn: (event: MessageEvent<unknown>) => void) => listeners.delete(fn),
      postMessage: (data: unknown, targetOrigin: string) => { sentMessages.push({ data, targetOrigin }); },
    } as unknown as Window;

    mountChaseSyncHandoffBridge(PRODUCTION_CHASE_SYNC_HANDOFF_TARGET, storage, fakeWindow);

    for (const listener of listeners) {
      listener({
        source: fakeWindow,
        origin: "https://www.perks-reminder.com",
        data: { type: "perks-reminder:chase-sync-ready", transferId: mailbox.transferId },
      } as MessageEvent<unknown>);
    }

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0].data).toMatchObject({
      type: "perks-reminder:chase-sync-payload",
      transferId: mailbox.transferId,
      nonce: mailbox.nonce,
    });

    for (const listener of listeners) {
      listener({
        source: fakeWindow,
        origin: "https://www.perks-reminder.com",
        data: {
          type: "perks-reminder:chase-sync-accepted",
          transferId: mailbox.transferId,
          nonce: mailbox.nonce,
        },
      } as MessageEvent<unknown>);
    }

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(memory.has(CHASE_SYNC_MAILBOX_KEY)).toBe(false);
  });
});
