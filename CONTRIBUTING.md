# Contributing

Card catalog updates, benefit usage guides, bug fixes, MCP/CLI improvements, and documentation pull requests are welcome. Fork the repository, make your change on a branch, and open a pull request against `main`.

## Updating the Credit Card & Benefit Catalog

The canonical catalog lives in `packages/core/src/catalog/static-catalog.ts` (45 U.S. cards, 166 credits, and 34 usage guides in `packages/core/src/catalog/benefit-usage-ways.ts`).

When updating or adding cards and benefits:

1. **Keep every existing `catalogKey` immutable.** Never rename an existing card or benefit `catalogKey`; encode scheduled fee or credit changes with structured lifecycle metadata (`sunsetAfter`, `upcomingChanges`, `openDrift`, `lastVerifiedAt`) backed by official issuer URLs.
2. **Keep `packages/core` strictly runtime-agnostic.** Zero Node.js builtin (`node:*`), database, or framework imports inside `packages/core/src/`.
3. **Verify locally before opening your PR:**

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
