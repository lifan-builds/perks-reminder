#!/usr/bin/env tsx
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
/**
 * Deterministic offline catalog freshness audit.
 *
 *   npm run catalog:freshness
 *   npm run catalog:freshness -- --today 2027-01-02
 *   npm run catalog:freshness -- --json --out build/catalog-freshness
 *
 * Audits the Catalog in effect on --today (resolveCatalogForDate); makes zero
 * network calls and never touches a database. Exits 1 on error-severity findings.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  auditCatalogFreshness,
  catalogDay,
  getPublicStaticCards,
  isCatalogIsoDate,
  resolveCatalogForDate,
  type FreshnessReport,
} from "@perks-reminder/core";

interface Arguments {
  today: string;
  horizonDays: number;
  json: boolean;
  out: string | null;
}

function parseArguments(argv: string[]): Arguments {
  const value = (flag: string) => {
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const today = value("--today") ?? catalogDay(new Date());
  if (!isCatalogIsoDate(today)) throw new Error(`--today must be YYYY-MM-DD, got ${today}.`);
  const horizonDays = Number(value("--horizon-days") ?? 45);
  if (!Number.isInteger(horizonDays) || horizonDays < 0) throw new Error("--horizon-days must be a non-negative integer.");
  return {
    today,
    horizonDays,
    json: argv.includes("--json"),
    out: value("--out") ?? null,
  };
}

function renderMarkdown(report: FreshnessReport): string {
  const lines = [
    `# Catalog freshness — ${report.generatedFor}`,
    "",
    `${report.cards} cards, ${report.benefits} benefits, horizon ${report.horizonDays} days: ` +
      `${report.counts.error} errors, ${report.counts.warning} warnings, ${report.counts.info} info.`,
    "",
    "| Severity | Code | Card | Subject | Date | Finding | Action |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...report.findings.map((finding) =>
      `| ${finding.severity} | ${finding.code} | ${finding.cardName} | ${finding.subject.replace(/\|/g, "/")} | ${finding.date ?? ""} | ${finding.message.replace(/\|/g, "/")} | ${finding.action} |`),
  ];
  return `${lines.join("\n")}\n`;
}

function printSummary(report: FreshnessReport) {
  console.log(`Catalog freshness for ${report.generatedFor}: ${report.counts.error} errors, ${report.counts.warning} warnings, ${report.counts.info} info (${report.cards} cards, ${report.benefits} benefits).`);
  for (const finding of report.findings.filter((candidate) => candidate.severity !== "info")) {
    console.log(`  ${finding.severity.toUpperCase().padEnd(7)} ${finding.code.padEnd(22)} ${finding.cardName} — ${finding.subject}: ${finding.message}`);
  }
  const info = report.findings.filter((finding) => finding.severity === "info");
  if (info.length > 0) {
    const byCode = info.reduce<Record<string, number>>((counts, finding) => ({ ...counts, [finding.code]: (counts[finding.code] ?? 0) + 1 }), {});
    console.log(`  INFO    ${Object.entries(byCode).map(([code, count]) => `${code}: ${count}`).join(", ")}`);
  }
}

async function main() {
  const args = parseArguments(process.argv.slice(2));
  const report = auditCatalogFreshness(resolveCatalogForDate(args.today).cards, getPublicStaticCards(args.today), {
    today: args.today,
    horizonDays: args.horizonDays,
  });

  if (args.json) console.log(JSON.stringify(report, null, 2));
  else printSummary(report);

  if (args.out) {
    const directory = resolve(process.cwd(), args.out);
    await mkdir(directory, { recursive: true });
    await writeFile(resolve(directory, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
    await writeFile(resolve(directory, "report.md"), renderMarkdown(report));
    if (!args.json) console.log(`Wrote ${args.out}/report.{json,md}.`);
  }

  if (report.counts.error > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
