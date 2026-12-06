# `@perks-reminder/core`

Runtime-agnostic shared domain engine for [Perks Reminder](https://www.perks-reminder.com):

- Canonical 45-card / 166-benefit / 34-usage-guide U.S. credit card catalog (`predefinedCardsData`, `getDefaultCatalogIndex`)
- Deterministic cycle materialization (monthly, quarterly, semi-annual, annual, anniversary, 48-month)
- Statement credit reconciler (CSV/TSV/free-form text + SHA-256 `lineFingerprint` dedupe)
- RFC 5545 `.ics` safe-by reminder calendar generator
- Lossless `ledger.json` v2.0 Zod schema & `LedgerRepository` contract
- Shared 14-tool MCP server registration (`registerPerksTools`, `createPerksMcpServer`)

Zero Prisma, Next.js, or Node builtin imports.

## Usage

For the ready-to-run stdio MCP server and CLI, install [`perks-reminder`](https://www.npmjs.com/package/perks-reminder):

```bash
npx -y perks-reminder mcp
```

To embed the shared core directly:

```ts
import { getDefaultCatalogIndex, createPerksMcpServer } from '@perks-reminder/core';
```

## License

`AGPL-3.0-only` with Section 7 attribution terms. See `LICENSE`, `ATTRIBUTION.md`, and `TRADEMARKS.md`.

> Based on Perks Reminder by lifan-builds (https://github.com/lifan-builds/perks-reminder)
