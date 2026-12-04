// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  CHASE_OBSERVATION_CONTRACT_VERSION_V1,
  CHASE_PARSER_VERSION,
  type IssueCode,
  type NormalizedChaseCardObservationV1,
  type ScanSummaryV1,
  type StoredCardRecordV1,
} from "@/lib/amex-benefit-reader/contract";
import { reconcileCardIdentity } from "@/lib/amex-benefit-reader/identity";
import type {
  CardIdentityService,
  Clock,
  ResultStore,
  ScanReporter,
  VisibleContextGuard,
  VisiblePageContext,
} from "@/lib/amex-benefit-reader/scan-engine";
import type { CardAttemptResult, CardIdentityMetadata } from "@/lib/amex-benefit-reader/storage-policy";
import { ChaseReadError, type ChaseCollectionResult } from "./chase-collector";

export interface ChaseCollectorPort {
  collect(signal: AbortSignal, referenceDate: Date): Promise<ChaseCollectionResult>;
}

function createScanId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function issueFromError(error: unknown): IssueCode {
  if (error instanceof ChaseReadError) return error.issueCode;
  return "response_schema_invalid";
}

export class ChaseBenefitScanEngine {
  private activeController: AbortController | null = null;

  constructor(
    private readonly collector: ChaseCollectorPort,
    private readonly visibleContext: VisibleContextGuard,
    private readonly store: ResultStore,
    private readonly identity: CardIdentityService,
    private readonly reporter: ScanReporter,
    private readonly clock: Clock = { now: () => new Date() },
  ) {}

  get isScanning(): boolean {
    return this.activeController !== null;
  }

  cancel(): void {
    this.activeController?.abort();
  }

  async scanAllCards(): Promise<ScanSummaryV1> {
    if (this.activeController) throw new Error("A scan is already active in this tab.");
    const controller = new AbortController();
    this.activeController = controller;
    try {
      const signal = controller.signal;
      const now = this.clock.now();
      const startedAt = now.toISOString();
      const scanId = createScanId();
      const dispositions: ScanSummaryV1["cards"] = [];
      let capturedContext: VisiblePageContext | null = null;
      let collection: ChaseCollectionResult | null = null;
      let attemptedCardCount = 0;
      let discoveredCardCount = 0;
      let unknownAccountVariantCount = 0;
      let interrupted = false;
      let discoveryFailed = false;
      let visibleContextResult: ScanSummaryV1["visibleContext"] = "unavailable";

      this.reporter.report({ type: "started" });
      try {
        try {
          capturedContext = this.visibleContext.capture();
        } catch {
          capturedContext = null;
        }
        if (signal.aborted) throw new ChaseReadError("scan_cancelled");
        const initialStore = await this.store.load();
        await this.store.recordScanSummary({
          scanId,
          startedAt,
          finishedAt: this.clock.now().toISOString(),
          status: "interrupted",
          discoveredCardCount: 0,
          attemptedCardCount: 0,
          unknownAccountVariantCount: 0,
          cards: [],
          visibleContext: "unavailable",
        });

        collection = await this.collector.collect(signal, now);
        discoveredCardCount = collection.cards.length;
        unknownAccountVariantCount = collection.unknownVariantCount;
        this.reporter.report({
          type: "discovered",
          cardCount: discoveredCardCount,
          unknownEntryCount: unknownAccountVariantCount,
        });

        const claimed = new Set<string>();
        for (let index = 0; index < collection.cards.length; index += 1) {
          if (signal.aborted) throw new ChaseReadError("scan_cancelled");
          const transientCard = collection.cards[index];
          let rawAccountToken = transientCard.rawAccountToken;
          transientCard.rawAccountToken = "";
          if (!transientCard.canceled) attemptedCardCount += 1;

          let prepared;
          try {
            prepared = await this.identity.prepareCard({
              rawAccountToken,
              productName: transientCard.productName,
              endingDigits: transientCard.endingDigits,
            });
          } catch {
            rawAccountToken = "";
            dispositions.push({ localCardId: null, result: "failed", issueCode: "identity_unavailable" });
            continue;
          } finally {
            rawAccountToken = "";
          }

          const resolution = reconcileCardIdentity({
            sourceFingerprint: prepared.sourceFingerprint,
            productName: prepared.productName,
            endingDigits: prepared.endingDigits,
            records: initialStore.cards,
            claimedLocalCardIds: claimed,
          });
          if (resolution.kind === "ambiguous" || resolution.kind === "conflict") {
            dispositions.push({
              localCardId: null,
              result: "failed",
              issueCode: resolution.kind === "ambiguous" ? "identity_ambiguous" : "identity_conflict",
            });
            continue;
          }

          const localCardId = resolution.localCardId;
          claimed.add(localCardId);
          const identity: CardIdentityMetadata = {
            localCardId,
            sourceFingerprint: prepared.sourceFingerprint,
            productName: prepared.productName,
            endingDigits: prepared.endingDigits,
          };

          const commit = async (attempt: CardAttemptResult): Promise<StoredCardRecordV1> => {
            const dispositionEntry: ScanSummaryV1["cards"][number] = {
              localCardId: attempt.identity.localCardId,
              result: attempt.disposition === "failed" && attempt.errorCode === "account_canceled"
                ? "skipped"
                : attempt.disposition,
              issueCode: attempt.disposition === "failed"
                ? attempt.errorCode
                : attempt.observation.issueCodes[0] ?? null,
            };
            const record = await this.store.commitCard(attempt, {
              scanId,
              startedAt,
              finishedAt: this.clock.now().toISOString(),
              status: "interrupted",
              discoveredCardCount,
              attemptedCardCount,
              unknownAccountVariantCount,
              cards: [...dispositions, dispositionEntry],
              visibleContext: "unavailable",
            });
            dispositions.push(dispositionEntry);
            return record;
          };

          if (transientCard.canceled) {
            const record = await commit({
              disposition: "failed",
              identity,
              attemptedAt: this.clock.now().toISOString(),
              errorCode: "account_canceled",
            });
            this.reportCardCommitted(record);
            continue;
          }

          this.reporter.report({
            type: "card",
            cardIndex: index + 1,
            cardCount: collection.cards.length,
            productName: prepared.productName,
            endingDigits: prepared.endingDigits,
            phase: "normalizing",
          });

          const issueCodes = Array.from(new Set<IssueCode>([
            ...transientCard.issueCodes,
            ...(resolution.kind === "reconciled" ? ["display_reconciled" as const] : []),
          ]));
          const disposition = issueCodes.length ? "partial" as const : "complete" as const;
          const observedAt = this.clock.now().toISOString();
          const observation: NormalizedChaseCardObservationV1 = {
            contractVersion: CHASE_OBSERVATION_CONTRACT_VERSION_V1,
            issuer: "chase_us",
            localCardId,
            productName: prepared.productName,
            endingDigits: prepared.endingDigits,
            observedAt,
            parserVersion: CHASE_PARSER_VERSION,
            scanId,
            completeness: disposition,
            issueCodes,
            benefits: transientCard.benefits,
          };
          const record = await commit({
            disposition,
            identity,
            attemptedAt: observedAt,
            observation,
          });
          this.reportCardCommitted(record);
        }
      } catch (error) {
        const code = issueFromError(error);
        if (code === "scan_cancelled") interrupted = true;
        else {
          discoveryFailed = collection === null;
          if (discoveryFailed) dispositions.push({ localCardId: null, result: "failed", issueCode: code });
        }
      } finally {
        collection?.cards.forEach((card) => { card.rawAccountToken = ""; });
        collection = null;
        this.reporter.report({ type: "verifying_context" });
        if (capturedContext) {
          try {
            visibleContextResult = this.visibleContext.verifyUnchanged(capturedContext) ? "unchanged" : "changed";
          } catch {
            visibleContextResult = "unavailable";
          }
        }
      }

      const hasFailure = dispositions.some((item) => item.result === "failed");
      const hasPartial = dispositions.some((item) => item.result === "partial");
      const noSuccessfulCards = discoveredCardCount > 0
        && !dispositions.some((item) => item.result === "complete" || item.result === "partial" || item.result === "skipped");
      const status: ScanSummaryV1["status"] = interrupted
        ? "interrupted"
        : discoveryFailed || discoveredCardCount === 0 || noSuccessfulCards
          ? "failed"
          : hasFailure || hasPartial || unknownAccountVariantCount > 0 || visibleContextResult !== "unchanged"
            ? "partial"
            : "complete";

      const summary: ScanSummaryV1 = {
        scanId,
        startedAt,
        finishedAt: this.clock.now().toISOString(),
        status,
        discoveredCardCount,
        attemptedCardCount,
        unknownAccountVariantCount,
        cards: dispositions,
        visibleContext: visibleContextResult,
      };
      await this.store.recordScanSummary(summary);
      this.reporter.report({ type: "finished", summary });
      return summary;
    } finally {
      this.activeController = null;
    }
  }

  private reportCardCommitted(record: StoredCardRecordV1): void {
    try {
      this.reporter.report({
        type: "card_committed",
        record,
        conflictDiagnostics: [],
        conflictDetails: { details: [], totalCount: 0, truncated: false },
      });
    } catch {
      // Isolate post-commit reporter errors.
    }
  }
}
