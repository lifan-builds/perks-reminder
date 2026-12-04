// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import type { AmexSyncConfiguration, AmexSyncMode } from "@/lib/amex-sync/mode";

export type ChaseSyncMode = AmexSyncMode;
export type ChaseSyncConfiguration = AmexSyncConfiguration;

export function resolveChaseSyncConfiguration(
  environment: Record<string, string | undefined> = process.env as Record<string, string | undefined>,
): ChaseSyncConfiguration {
  const mode = environment.CHASE_SYNC_MODE ?? environment.AMEX_SYNC_MODE;
  const hmacKey = environment.CHASE_SYNC_HMAC_KEY ?? environment.AMEX_SYNC_HMAC_KEY;
  if ((mode !== "preview" && mode !== "write") || !hmacKey || hmacKey.length < 32 || /\s/.test(hmacKey)) {
    return { mode: "off", hmacKey: null };
  }
  return { mode, hmacKey };
}
