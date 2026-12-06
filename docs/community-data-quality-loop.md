# Community Data Quality Loop

Perks Reminder keeps catalog corrections source-backed and non-destructive without altering a user's usage history.

## User-facing loop

1. Users open issues or pull requests with supporting official issuer or community sources.
2. Public catalog entries display provenance (`issuerSourceUrl`, `lastVerifiedAt`) and scheduled lifecycle changes (`sunsetAfter`, `upcomingChanges`, `openDrift`).

## Maintainer loop

1. Verify terms against issuer docs and attributable evidence, then update `packages/core/src/catalog/static-catalog.ts` while preserving every existing `catalogKey`.
2. Validate locally with `npm run build`, `npm test`, and `npm run catalog:freshness`.
3. Publish a new `@perks-reminder/core` release so local MCP/CLI installs and downstream hosted deployments pick up the updated catalog non-destructively.

## Guardrails

- Keep every existing `catalogKey` immutable so user wallets and usage histories continue matching across catalog updates.
- Synchronization is key-preserving and non-destructive: retired definitions stop creating future cycles while keeping prior history intact.
- Keep claimed ROI separate from subjective value assumptions, and never recommend refund-dependent or abuse-prone tactics.
