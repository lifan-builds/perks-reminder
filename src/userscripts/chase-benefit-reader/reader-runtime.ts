// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { CHASE_CARD_FINGERPRINT_DOMAIN } from "@/lib/amex-benefit-reader/identity";
import type {
  CardIdentityService,
  ResultStore,
  ScanReporter,
  VisibleContextGuard,
  VisiblePageContext,
} from "@/lib/amex-benefit-reader/scan-engine";
import {
  loadStoreValue,
  mergeCardAttempt,
  mergeScanSummary,
  type CardAttemptResult,
} from "@/lib/amex-benefit-reader/storage-policy";
import type { ScanSummaryV1, StoreEnvelopeV1, StoredCardRecordV1 } from "@/lib/amex-benefit-reader/contract";
import type { AmexSyncHandoffTargetName, MailboxStorage } from "@/lib/amex-benefit-reader/sync-mailbox";
import {
  ChaseBenefitCollector,
  isChaseAuthOrLoginRoute,
  isPrimaryChaseBenefitsOrOffersRoute,
  isSupportedChaseOrigin,
  type ChaseReadClientOptions,
} from "@/lib/chase-benefit-reader/chase-collector";
import { ChaseBenefitScanEngine } from "@/lib/chase-benefit-reader/scan-engine";
import {
  CHASE_SYNC_COVERAGE_LABELS,
  projectLatestChaseSyncEnvelope,
} from "@/lib/chase-benefit-reader/sync-contract";
import {
  CHASE_SYNC_MAILBOX_KEY,
  chaseSyncHandoffUrl,
  createChaseSyncMailbox,
  storeChaseSyncMailbox,
} from "@/lib/chase-benefit-reader/sync-mailbox";
import { AmexBenefitReaderPanel } from "@/userscripts/amex-benefit-reader/panel";
import {
  BrowserCardIdentityService,
  BrowserMailboxStorage,
  type ReaderStorage,
} from "@/userscripts/amex-benefit-reader/storage-port";

export const CHASE_READER_HOST_ID = "perks-reminder-chase-reader";
export const CHASE_STORE_KEY = "perksReminder.chaseBenefitReader.store.v1" as const;
export const CHASE_IDENTITY_SECRET_KEY = "perksReminder.chaseBenefitReader.identitySecret.v1" as const;
export const CHASE_AUTHENTICATED_UI_SELECTOR = [
  "[data-chase-card]",
  "[data-chase-benefit]",
  "[data-chase-offer]",
  "[data-testid*='card-benefits']",
  "[data-testid*='account-benefits']",
  "[data-testid*='benefit-tracker']",
  "[data-testid*='offer-tile']",
  "script[data-chase-benefits-state]",
  "script#__CHASE_BENEFITS_STATE__",
].join(", ");

export class ChaseBrowserResultStore implements ResultStore {
  constructor(private readonly storage: ReaderStorage) {}

  async load(): Promise<StoreEnvelopeV1> {
    const raw = await this.storage.getValue(CHASE_STORE_KEY, null);
    return loadStoreValue(raw, new Date().toISOString());
  }

  async commitCard(result: CardAttemptResult, checkpoint?: ScanSummaryV1): Promise<StoredCardRecordV1> {
    const current = await this.load();
    const merged = mergeCardAttempt(current, result);
    await this.storage.setValue(
      CHASE_STORE_KEY,
      checkpoint ? mergeScanSummary(merged.store, checkpoint) : merged.store,
    );
    return merged.record;
  }

  async recordScanSummary(summary: ScanSummaryV1): Promise<void> {
    const current = await this.load();
    await this.storage.setValue(CHASE_STORE_KEY, mergeScanSummary(current, summary));
  }

  async clear(): Promise<void> {
    await Promise.all([
      this.storage.deleteValue(CHASE_STORE_KEY),
      this.storage.deleteValue(CHASE_IDENTITY_SECRET_KEY),
      this.storage.deleteValue(CHASE_SYNC_MAILBOX_KEY),
    ]);
  }
}

export class ChaseVisibleContextGuard implements VisibleContextGuard {
  constructor(
    private readonly root: Document = document,
    private readonly getLocation: () => Pick<Location, "pathname" | "hash"> = () => window.location,
  ) {}

  capture(): VisiblePageContext {
    const loc = this.getLocation();
    const selected = this.root.querySelector<HTMLElement>(
      "[data-testid*='account-selector'], [data-testid*='selected-card'], [data-chase-card]",
    );
    return {
      route: `${loc.pathname}${loc.hash}`,
      selectedCardDisplayFingerprint: selected?.textContent?.trim().slice(0, 120) ?? null,
    };
  }

  verifyUnchanged(context: VisiblePageContext): boolean {
    const next = this.capture();
    return next.route === context.route
      && next.selectedCardDisplayFingerprint === context.selectedCardDisplayFingerprint;
  }
}

export function watchChaseSession(options: {
  scan(): Promise<void>;
  cancel(): void;
  isBusy(): boolean;
  root?: Document;
  location?: Pick<Location, "protocol" | "hostname" | "pathname" | "hash">;
}): () => void {
  const root = options.root ?? document;
  const location = options.location ?? window.location;
  let scanned = false;
  let stopped = false;
  let pending: ReturnType<typeof setTimeout> | undefined;

  const check = () => {
    if (stopped || !isSupportedChaseOrigin(location)) return;
    if (isChaseAuthOrLoginRoute(location)) {
      if (scanned) options.cancel();
      scanned = false;
      return;
    }
    if (scanned || !root.querySelector(CHASE_AUTHENTICATED_UI_SELECTOR)) return;
    scanned = true;
    if (options.isBusy()) return;
    void options.scan().catch(() => undefined);
  };

  const schedule = () => {
    if (!stopped && pending === undefined) {
      pending = setTimeout(() => {
        pending = undefined;
        check();
      }, 100);
    }
  };

  const observer = new MutationObserver(schedule);
  observer.observe(root.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-testid", "data-chase-card", "data-chase-benefit", "data-chase-offer"],
  });
  const timer = setInterval(check, 1000);
  window.addEventListener("pageshow", schedule);
  window.addEventListener("focus", schedule);
  check();

  return () => {
    stopped = true;
    observer.disconnect();
    clearInterval(timer);
    clearTimeout(pending);
    window.removeEventListener("pageshow", schedule);
    window.removeEventListener("focus", schedule);
  };
}

export interface ChaseReaderRuntimeAdapters {
  store: ResultStore;
  mailboxStorage: MailboxStorage;
  identity: CardIdentityService;
}

export interface ChaseReaderRuntimeOptions {
  initiallyCollapsed?: boolean;
  storage?: ReaderStorage;
  adapters?: ChaseReaderRuntimeAdapters;
  collectorOptions?: ChaseReadClientOptions;
}

function markMountedReaderVersion(version: string): void {
  document.getElementById(CHASE_READER_HOST_ID)?.setAttribute("data-reader-version", version);
}

export async function mountChaseBenefitReader(
  version: string,
  handoffTargetName: AmexSyncHandoffTargetName = "production",
  options: ChaseReaderRuntimeOptions = {},
): Promise<void> {
  if (
    !isSupportedChaseOrigin()
    || isChaseAuthOrLoginRoute()
    || document.getElementById(CHASE_READER_HOST_ID)
  ) {
    return;
  }

  const initiallyCollapsed = options.initiallyCollapsed ?? !isPrimaryChaseBenefitsOrOffersRoute();
  if (!options.adapters && !options.storage) {
    throw new Error("Chase benefit reader requires an explicit browser storage adapter.");
  }
  const adapters: ChaseReaderRuntimeAdapters = options.adapters ?? {
    store: new ChaseBrowserResultStore(options.storage!),
    mailboxStorage: new BrowserMailboxStorage(options.storage!),
    identity: new BrowserCardIdentityService(
      options.storage!,
      CHASE_IDENTITY_SECRET_KEY,
      CHASE_CARD_FINGERPRINT_DOMAIN,
    ),
  };

  const panelOptions = {
    initiallyCollapsed,
    hostId: CHASE_READER_HOST_ID,
    issuerLabel: "Chase",
    projectSyncEnvelope: projectLatestChaseSyncEnvelope,
    coverageLabels: CHASE_SYNC_COVERAGE_LABELS,
  };

  try {
    const initialStore = await adapters.store.load();
    if (document.getElementById(CHASE_READER_HOST_ID)) return;
    let engine: ChaseBenefitScanEngine | null = null;
    let panel: AmexBenefitReaderPanel | null = null;
    const reporter: ScanReporter = { report: (progress) => panel?.report(progress) };

    panel = new AmexBenefitReaderPanel(initialStore, {
      startScan: async () => {
        if (!engine) throw new Error("Still getting ready. Try again in a moment.");
        await engine.scanAllCards();
      },
      cancelScan: () => engine?.cancel(),
      syncReviewed: async () => {
        const popup = window.open("about:blank", "_blank");
        if (!popup) throw new Error("Allow pop-ups for Chase, then choose Sync to Perks Reminder again.");
        popup.opener = null;
        try {
          const projection = projectLatestChaseSyncEnvelope(await adapters.store.load());
          if (!projection.envelope) {
            throw new Error(
              projection.reason === "fresh_v3_scan_required"
                ? "Refresh your benefits before syncing."
                : "No Chase benefits are ready to sync. Try refreshing.",
            );
          }
          const mailbox = await createChaseSyncMailbox(projection.envelope);
          await storeChaseSyncMailbox(adapters.mailboxStorage, mailbox);
          popup.location.replace(chaseSyncHandoffUrl(mailbox.transferId, handoffTargetName));
        } catch (error) {
          popup.close();
          throw error;
        }
      },
      clearData: () => adapters.store.clear(),
    }, panelOptions);

    markMountedReaderVersion(version);
    engine = new ChaseBenefitScanEngine(
      new ChaseBenefitCollector(options.collectorOptions),
      new ChaseVisibleContextGuard(),
      adapters.store,
      adapters.identity,
      reporter,
    );
    const stopWatching = watchChaseSession({
      scan: () => panel!.start({ reveal: false }),
      cancel: () => engine?.cancel(),
      isBusy: () => panel!.isBusy,
    });
    window.addEventListener("beforeunload", () => {
      stopWatching();
      engine?.cancel();
    }, { once: true });
  } catch {
    if (document.getElementById(CHASE_READER_HOST_ID)) return;
    AmexBenefitReaderPanel.mountError(
      "Couldn’t load saved Chase benefits. Open Settings and clear them, then reload this page.",
      () => adapters.store.clear(),
      panelOptions,
    );
    markMountedReaderVersion(version);
  }
}
