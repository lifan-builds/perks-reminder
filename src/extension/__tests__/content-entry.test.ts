// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import {
  classifyHandoffUrl,
  isExactHandoffUrl,
} from "../../../extension/development/entrypoints/reader.content";

describe("Chrome handoff route classifier (AMEX + Chase)", () => {
  const location = (url: string): Pick<Location, "origin" | "pathname" | "search"> => {
    const parsed = new URL(url);
    return { origin: parsed.origin, pathname: parsed.pathname, search: parsed.search };
  };

  it.each([
    ["https://www.perks-reminder.com/integrations/amex-sync?transfer=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "amex", true],
    ["https://www.perks-reminder.com/integrations/chase-sync?transfer=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "chase", true],
    ["https://www.perks-reminder.com/integrations/amex-sync", null, false],
    ["https://www.perks-reminder.com/integrations/chase-sync", null, false],
    ["https://www.perks-reminder.com/integrations/amex-sync?transfer=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!", null, false],
    ["https://www.perks-reminder.com/integrations/chase-sync?transfer=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb!", null, false],
    ["https://www.perks-reminder.com/integrations/chase-sync?transfer=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb&extra=1", null, false],
    ["https://www.perks-reminder.com/integrations/amex-sync-other?transfer=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", null, false],
    ["https://www.perks-reminder.com/integrations/chase-sync-other?transfer=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", null, false],
    ["https://perks-reminder.com/integrations/chase-sync?transfer=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", null, false],
    ["http://www.perks-reminder.com/integrations/chase-sync?transfer=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", null, false],
  ] as const)("classifies %s as kind=%s exact=%s", (url, expectedKind, expectedExact) => {
    expect(classifyHandoffUrl(location(url))).toBe(expectedKind);
    expect(isExactHandoffUrl(location(url))).toBe(expectedExact);
  });
});
