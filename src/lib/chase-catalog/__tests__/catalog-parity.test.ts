// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { getPublicStaticCards } from "@/lib/static-catalog";
import {
  CHASE_CATALOG_IDENTITY_REGISTRY,
  CHASE_WRITABLE_DESTINATIONS,
} from "@/lib/chase-catalog/catalog-registry";
import {
  createChaseBrowserCreditMatcher,
  resolveChaseBrowserProduct,
} from "@/lib/chase-benefit-reader/supported-card-credits";
import {
  resolveServerChaseCredit,
  resolveServerChaseProduct,
} from "@/lib/chase-sync/server-evidence";

const ROOT = process.cwd();

function importSpecifiers(text: string): string[] {
  return Array.from(text.matchAll(/(?:from\s+|import\s*\()\s*['"]([^'"]+)['"]/g), (match) => match[1]);
}

describe("Chase catalog parity & neutral ownership", () => {
  it("maps every Chase card and benefit in static-catalog.ts 1-to-1 in CHASE_CATALOG_IDENTITY_REGISTRY", () => {
    const staticChaseCards = getPublicStaticCards().filter((card) => card.issuer === "Chase");
    expect(staticChaseCards.length).toBeGreaterThanOrEqual(16);

    const registryProducts = Object.values(CHASE_CATALOG_IDENTITY_REGISTRY);
    const registryCardKeys = new Set<string>(registryProducts.map((product) => product.catalogKey));

    for (const staticCard of staticChaseCards) {
      expect(registryCardKeys.has(staticCard.catalogKey)).toBe(true);
      const registryProduct = registryProducts.find((p) => p.catalogKey === staticCard.catalogKey)!;
      expect(registryProduct).toBeDefined();

      const registryBenefitKeys = new Set<string>(registryProduct.benefits.map((b) => b.catalogKey));
      for (const benefit of staticCard.benefits) {
        expect(registryBenefitKeys.has(benefit.catalogKey)).toBe(true);
      }
      expect(registryProduct.benefits).toHaveLength(staticCard.benefits.length);
    }
  });

  it("keeps chase-catalog and chase-benefit-reader free of server sync imports and external URLs", () => {
    const catalogDir = join(ROOT, "src/lib/chase-catalog");
    const catalogImports = readdirSync(catalogDir)
      .filter((name) => name.endsWith(".ts"))
      .flatMap((name) => importSpecifiers(readFileSync(join(catalogDir, name), "utf8")));
    expect(catalogImports.some((s) => s.includes("chase-benefit-reader") || s.includes("chase-sync") || s.includes("amex-sync"))).toBe(false);

    const readerDir = join(ROOT, "src/lib/chase-benefit-reader");
    const readerImports = readdirSync(readerDir)
      .filter((name) => name.endsWith(".ts"))
      .flatMap((name) => importSpecifiers(readFileSync(join(readerDir, name), "utf8")));
    expect(readerImports.some((s) => s.includes("/chase-sync/") || s.includes("/amex-sync/") || s.includes("static-catalog"))).toBe(false);
  });

  it.each([
    ["Chase Sapphire Reserve", "chase-sapphire-reserve", "$300 Annual Travel Credit", { startDate: "2026-01-01", endDate: "2026-12-31" }, "chase-sapphire-reserve:travel"],
    ["Chase Sapphire Reserve", "chase-sapphire-reserve", "$150 Semi-Annual Fine Dining Credit", { startDate: "2026-07-01", endDate: "2026-12-31" }, "chase-sapphire-reserve:fine-dining"],
    ["Chase Sapphire Reserve", "chase-sapphire-reserve", "$500 The Edit by Chase Travel Credit", { startDate: "2026-01-01", endDate: "2026-12-31" }, "chase-sapphire-reserve:the-edit"],
    ["Chase Sapphire Reserve", "chase-sapphire-reserve", "$150 StubHub & viagogo Event Ticket Credit", { startDate: "2026-07-01", endDate: "2026-12-31" }, "chase-sapphire-reserve:stubhub"],
    ["Chase Sapphire Preferred", "chase-sapphire-preferred", "$100 Annual Chase Travel Hotel Credit", { startDate: "2026-01-01", endDate: "2026-12-31" }, "chase-sapphire-preferred:hotel"],
    ["Chase Sapphire Preferred", "chase-sapphire-preferred", "$10 Monthly DoorDash Non-Restaurant Credit", { startDate: "2026-12-01", endDate: "2026-12-31" }, "chase-sapphire-preferred:doordash"],
    ["The Ritz-Carlton Credit Card", "the-ritz-carlton-credit-card", "$300 Annual Travel Credit", { startDate: "2026-01-01", endDate: "2026-12-31" }, "the-ritz-carlton-credit-card:travel"],
    ["Chase Sapphire Reserve for Business", "sapphire-reserve-for-business", "$200 ZipRecruiter Credit", { startDate: "2026-07-01", endDate: "2026-12-31" }, "sapphire-reserve-for-business:ziprecruiter"],
    ["Chase Freedom Flex", "chase-freedom-flex", "5% Cash Back Quarterly Categories", { startDate: "2026-10-01", endDate: "2026-12-31" }, "chase-freedom-flex:quarterly-5-percent"],
    ["United Explorer Card", "chase-united-explorer-card", "$50 United Hotels credit", { startDate: "2026-01-01", endDate: "2026-12-31" }, "chase-united-explorer-card:united-hotels"],
    ["United Quest Card", "chase-united-quest-card", "$125 annual United purchase credit", { startDate: "2026-01-01", endDate: "2026-12-31" }, "chase-united-quest-card:united-purchase"],
    ["Southwest Rapid Rewards Priority Credit Card", "southwest-rapid-rewards-priority-credit-card", "4 Upgraded Boardings per year", { startDate: "2026-01-01", endDate: "2026-12-31" }, "southwest-rapid-rewards-priority-credit-card:upgraded-boardings"],
  ] as const)(
    "resolves %s (%s) -> %s identically in browser and server evidence",
    (productName, expectedProductKey, providerTitle, range, expectedFamilyKey) => {
      const browserProduct = resolveChaseBrowserProduct(productName);
      expect(browserProduct.disposition).toBe("matched");
      if (browserProduct.disposition === "matched") {
        expect(browserProduct.match.productKey).toBe(expectedProductKey);
      }
      expect(resolveServerChaseProduct(productName)).toBe(expectedProductKey);

      const sourcePeriod = { kind: "calendar_date_range" as const, ...range, timeZone: "UTC" as const };
      const browserMatch = createChaseBrowserCreditMatcher(productName)(providerTitle, { sourcePeriod });
      expect(browserMatch?.creditFamilyKey).toBe(expectedFamilyKey);

      const serverMatch = resolveServerChaseCredit(expectedProductKey, providerTitle, { sourcePeriod });
      expect(serverMatch?.creditFamilyKey).toBe(expectedFamilyKey);
      expect(CHASE_WRITABLE_DESTINATIONS.some((d) => d.creditFamilyKey === expectedFamilyKey)).toBe(true);
    },
  );

  it("enforces hard product conflict boundaries between personal and business / sibling Chase tiers", () => {
    expect(resolveChaseBrowserProduct("Sapphire Reserve for Business").match?.productKey).toBe("sapphire-reserve-for-business");
    expect(resolveChaseBrowserProduct("Chase Sapphire Reserve").match?.productKey).toBe("chase-sapphire-reserve");
    expect(resolveChaseBrowserProduct("United Business Card").match?.productKey).toBe("chase-united-business-card");
    expect(resolveChaseBrowserProduct("United Quest Card").match?.productKey).toBe("chase-united-quest-card");
    expect(resolveChaseBrowserProduct("Southwest Rapid Rewards Performance Business Card").match?.productKey).toBe(
      "southwest-rapid-rewards-performance-business-card",
    );
    expect(resolveChaseBrowserProduct("American Express Platinum Card").match).toBeNull();
  });
});
