// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { predefinedCardsData } from "@perks-reminder/core";
import type { StaticPredefinedCard } from "@perks-reminder/core";
import { validateStaticCatalog } from "@perks-reminder/core";

function copyCatalog(): StaticPredefinedCard[] {
  return JSON.parse(JSON.stringify(predefinedCardsData)) as StaticPredefinedCard[];
}

describe("global static catalog validation", () => {
  it("validates every explicit identity and preserves AMEX invariants", () => {
    expect(validateStaticCatalog(predefinedCardsData)).toEqual({
      cards: 45,
      benefits: 166,
      amexCards: 12,
      amexBenefits: 59,
      amexWritableBenefits: 50,
    });
  });

  it("keeps identity stable when mutable terms and source ordering change", () => {
    const catalog = copyCatalog();
    const card = catalog.find((candidate) => candidate.catalogKey === "card:csp")!;
    const originalCardKey = card.catalogKey;
    const originalBenefitKeys = card.benefits.map((benefit) => benefit.catalogKey).sort();
    card.name = "Renamed product terms";
    card.benefits[0].description = "Rewritten current benefit terms";
    card.benefits = [...card.benefits].reverse();

    expect(validateStaticCatalog(catalog)).toEqual(expect.objectContaining({ cards: 45, benefits: 166 }));
    expect(card.catalogKey).toBe(originalCardKey);
    expect(card.benefits.map((benefit) => benefit.catalogKey).sort()).toEqual(originalBenefitKeys);
  });

  it("matches AMEX rows by key after source order changes", () => {
    const catalog = copyCatalog();
    const platinum = catalog.find((card) => card.catalogKey === "card:american-express-platinum-card")!;
    platinum.benefits = [...platinum.benefits].reverse();
    expect(validateStaticCatalog(catalog).amexBenefits).toBe(59);
  });

  it.each([
    ["missing", (catalog: StaticPredefinedCard[]) => { (catalog[0] as { catalogKey?: string }).catalogKey = undefined; }],
    ["duplicate key", (catalog: StaticPredefinedCard[]) => { catalog[1].catalogKey = catalog[0].catalogKey; }],
    ["duplicate persisted name", (catalog: StaticPredefinedCard[]) => { catalog[1].name = catalog[0].name; }],
    ["positional", (catalog: StaticPredefinedCard[]) => { catalog[0].benefits[0].catalogKey = "benefit:csp:1"; }],
    ["parent", (catalog: StaticPredefinedCard[]) => { catalog[0].benefits[0].parentCatalogKey = "card:wrong-parent"; }],
    ["partial AMEX", (catalog: StaticPredefinedCard[]) => { delete catalog.find((card) => card.issuer === "American Express")!.benefits[0].periodKey; }],
    ["registry", (catalog: StaticPredefinedCard[]) => { catalog.find((card) => card.issuer === "American Express")!.benefits[0].catalogKey += "-changed"; }],
  ])("rejects %s identity drift", (_label, mutate) => {
    const catalog = copyCatalog();
    mutate(catalog);
    expect(() => validateStaticCatalog(catalog)).toThrow();
  });
});
