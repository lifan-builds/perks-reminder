# Community Data Quality Loop

Perks Reminder keeps catalog corrections source-backed and non-destructive without altering a user's usage history.

## User-facing loop

1. Users submit correction suggestions from benefit cards, guide pages, and catalog pages with supporting issuer or community sources.
2. Public surfaces display provenance and last-updated dates.

## Maintainer loop

1. Verify terms against issuer docs and attributable evidence; record provenance via `card-templates/` and update `src/lib/static-catalog.ts` while preserving every existing `catalogKey`.
2. Validate locally with `npm run card-template:validate` and `npm run catalog:freshness`.
3. Review the global sync plan (`npm run sync:global-catalog -- --dry-run`) before any database-backed rollout (`--apply` requires target verification and `SYNC_GLOBAL_CATALOG`; follow [AGENTS.md](../AGENTS.md)).

## Guardrails

- Static catalog or seed edits alone do not update existing users.
- Synchronization is key-preserving and non-destructive: retired definitions stop creating future statuses while keeping prior history intact.
- Keep claimed ROI separate from subjective value assumptions, and never recommend refund-dependent or abuse-prone tactics.
