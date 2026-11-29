// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { AmexApiClient } from "@/lib/amex-benefit-reader/amex-api-client";
import { AmexBenefitScanEngine, type ScanReporter } from "@/lib/amex-benefit-reader/scan-engine";
import {
  amexSyncHandoffUrl,
  createAmexSyncMailbox,
  storeAmexSyncMailbox,
  type AmexSyncHandoffTargetName,
} from "@/lib/amex-benefit-reader/sync-mailbox";
import { projectLatestV3SyncEnvelope } from "@/lib/amex-benefit-reader/sync-contract";
import { AMEX_READER_HOST_ID, AmexBenefitReaderPanel } from "./panel";
import {
  TampermonkeyCardIdentityService,
  TampermonkeyMailboxStorage,
  TampermonkeyResultStore,
} from "./tampermonkey-storage";
import type { CardIdentityService, ResultStore } from "@/lib/amex-benefit-reader/scan-engine";
import type { MailboxStorage } from "@/lib/amex-benefit-reader/sync-mailbox";
import {
  AmexVisibleContextGuard,
  isPrimaryAmexBenefitsRoute,
  isSupportedAmexOrigin,
  SELECTED_CARD_DISPLAY,
} from "./visible-context";

/** Observe the account UI, never credentials, cookies, or intercepted traffic. */
export function watchAmexLogin(options: {
  scan(): Promise<void>;
  cancel(): void;
  isBusy(): boolean;
  root?: Document;
  location?: Pick<Location, "origin" | "pathname">;
}): () => void {
  const root = options.root ?? document;
  const location = options.location ?? window.location;
  let scanned = false;
  let stopped = false;
  let pending: ReturnType<typeof setTimeout> | undefined;

  const check = () => {
    if (stopped || !isSupportedAmexOrigin(location)) return;
    // Explicit login transitions re-arm a same-document login. A temporarily
    // missing selector during SPA rendering must not trigger another scan.
    if (/(?:^|\/)(?:log-?in|logon|log-?out|sign-?in|sign-?out)(?:\/|$)/i.test(location.pathname)) {
      if (scanned) options.cancel();
      scanned = false;
      return;
    }
    if (scanned || !root.querySelector(SELECTED_CARD_DISPLAY)) return;
    scanned = true;
    // A manual scan already in progress satisfies this login too.
    if (options.isBusy()) return;
    // Do not retry on DOM mutations, cancellation, or failed authentication.
    void options.scan().catch(() => undefined);
  };
  const schedule = () => {
    if (!stopped && pending === undefined) pending = setTimeout(() => {
      pending = undefined;
      check();
    }, 100);
  };
  const observer = new MutationObserver(schedule);
  observer.observe(root.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-testid", "role"] });
  // History API transitions do not necessarily mutate the DOM or emit popstate.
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

function markMountedReaderVersion(version: string): void {
  document.getElementById(AMEX_READER_HOST_ID)?.setAttribute("data-reader-version", version);
}

export interface ReaderRuntimeAdapters {
  store: ResultStore;
  mailboxStorage: MailboxStorage;
  identity: CardIdentityService;
}

export interface ReaderRuntimeOptions {
  initiallyCollapsed?: boolean;
  adapters?: ReaderRuntimeAdapters;
}

export async function mountAmexBenefitReader(
  version: string,
  handoffTargetName: AmexSyncHandoffTargetName = "production",
  options: ReaderRuntimeOptions = {},
): Promise<void> {
  if (!isSupportedAmexOrigin() || document.getElementById(AMEX_READER_HOST_ID)) return;

  const initiallyCollapsed = options.initiallyCollapsed ?? !isPrimaryAmexBenefitsRoute();
  const store = options.adapters?.store ?? new TampermonkeyResultStore();
  const adapters = options.adapters ?? {
    store,
    mailboxStorage: new TampermonkeyMailboxStorage(),
    identity: new TampermonkeyCardIdentityService(),
  };
  try {
    const initialStore = await store.load();
    if (document.getElementById(AMEX_READER_HOST_ID)) return;
    let engine: AmexBenefitScanEngine | null = null;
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
        if (!popup) throw new Error("Allow pop-ups for Amex, then choose Sync to Perks Reminder again.");
        popup.opener = null;
        try {
          const projection = projectLatestV3SyncEnvelope(await store.load());
          if (!projection.envelope) {
            throw new Error(projection.reason === "fresh_v3_scan_required"
              ? "Refresh your benefits before syncing."
              : "No benefits are ready to sync. Try refreshing.");
          }
          const mailbox = await createAmexSyncMailbox(projection.envelope);
          await storeAmexSyncMailbox(adapters.mailboxStorage, mailbox);
          popup.location.replace(amexSyncHandoffUrl(mailbox.transferId, handoffTargetName));
        } catch (error) {
          popup.close();
          throw error;
        }
      },
      clearData: () => store.clear(),
    }, { initiallyCollapsed });
    markMountedReaderVersion(version);
    engine = new AmexBenefitScanEngine(
      new AmexApiClient(),
      new AmexVisibleContextGuard(),
      store,
      adapters.identity,
      reporter,
    );
    const stopWatching = watchAmexLogin({
      scan: () => panel!.start({ reveal: false }),
      cancel: () => engine?.cancel(),
      isBusy: () => panel!.isBusy,
    });
    window.addEventListener("beforeunload", () => {
      stopWatching();
      engine?.cancel();
    }, { once: true });
  } catch {
    if (document.getElementById(AMEX_READER_HOST_ID)) return;
    AmexBenefitReaderPanel.mountError(
      "Couldn’t load saved benefits. Open Settings and clear them, then reload this page.",
      () => store.clear(),
      { initiallyCollapsed },
    );
    markMountedReaderVersion(version);
  }
}
