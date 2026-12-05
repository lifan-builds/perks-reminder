#!/usr/bin/env tsx
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
/**
 * Builds the static, DB-free `public/catalog.json` snapshot consumed by
 * Perks Reminder Local (ETag refresh) and public catalog clients.
 *
 *   npm run catalog:build-json
 *   npm run catalog:build-json -- --out public/catalog.json
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { buildCatalogSnapshotJson } from "@perks-reminder/core";

function resolveOutputPath(argv: string[]): string {
  const outIdx = argv.indexOf("--out");
  const target = outIdx >= 0 && argv[outIdx + 1] ? argv[outIdx + 1] : "public/catalog.json";
  return resolve(process.cwd(), target);
}

async function main(): Promise<void> {
  const outPath = resolveOutputPath(process.argv.slice(2));
  const snapshot = buildCatalogSnapshotJson();

  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");

  console.log(
    `Wrote ${outPath} (version ${snapshot.catalogVersion}: ${snapshot.counts.cards} cards, ` +
      `${snapshot.counts.benefits} benefits, ${snapshot.counts.usageWays} usage guides).`
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
