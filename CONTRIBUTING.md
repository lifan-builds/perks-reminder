# Contributing

Card catalog updates, benefit usage guides, bug fixes, MCP/CLI improvements, and documentation pull requests are welcome. Fork the repository, make your change on a branch, and open a pull request against `main`.

## Updating the Credit Card & Benefit Catalog

The canonical catalog lives in `packages/core/src/catalog/static-catalog.ts` (88 U.S. cards, 377 credits, and 44 usage guides).

When updating or adding cards and benefits:

1. **Keep every existing `catalogKey` immutable.** Never rename an existing card or benefit `catalogKey`; encode scheduled fee or credit changes with structured lifecycle metadata (`sunsetAfter`, `upcomingChanges`, `openDrift`, `lastVerifiedAt`) backed by official issuer URLs.
2. **Author issuer changes ahead of time; never on the effective day.** `resolveCatalogForDate(asOf)` projects the catalog in effect on any UTC day:
   - *Ending benefit:* keep it on its card with `sunsetAfter` (last valid day). From the next day it resolves into a retirement record automatically.
   - *Same-key change:* add an `upcomingChanges` entry whose patch fields (`annualFee` on cards; `maxAmount`, `description`, `usageTips` on benefits; `content`, `tips` on usage guides) apply from `effectiveOn`. An entry without patch fields is a notice.
   - *Replacement:* end the old benefit with `sunsetAfter` and add the new one with `effectiveFrom` = the next day (plus `replacesCatalogKey` and a `CATALOG_TRANSITION_MAP` entry when user statuses should migrate). It stays hidden until it starts, so the card never lists both.
3. **Keep `packages/core` strictly runtime-agnostic.** Zero Node.js builtin (`node:*`), database, or framework imports inside `packages/core/src/`.
4. **Verify locally before opening your PR:**

```bash
npm install
npm run build
npm run typecheck
npm test
npm run catalog:freshness
```

## License, Attribution & Trademarks

- Core engine, Local MCP/CLI, catalog, and scripts are open source under the [GNU Affero General Public License, Version 3 only](LICENSE) (`AGPL-3.0-only`) with Section 7 terms in [ATTRIBUTION.md](ATTRIBUTION.md) and trademark rules in [TRADEMARKS.md](TRADEMARKS.md).
- The Agent Skill under `skills/perks-reminder/` is licensed under the [MIT License](skills/perks-reminder/LICENSE).

## Contributor License Agreement

Sign the [CLA](CLA.md) once, on your first pull request. The CLA Assistant bot comments and asks you to reply with:

> I have read the CLA Document and I hereby sign the CLA

You keep the copyright in your contribution. The CLA lets lifan-builds distribute contributions under `AGPL-3.0-only` / `MIT` as well as in the hosted service at `www.perks-reminder.com`.
