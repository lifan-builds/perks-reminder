// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

// Canonical domain enums & structured errors
export * from './types/index.js';

// Catalog data, lifecycle, validation, freshness, usage matching, & lookup index
export * from './catalog/amex-catalog/catalog-registry.js';
export * from './catalog/amex-catalog/source-credit-policy.js';
export * from './catalog/american-express-card-catalog.js';
export * from './catalog/benefit-usage-matching.js';
export * from './catalog/earn-rates.js';
export * from './catalog/rotating-calendar.js';
export * from './catalog/merchant-category-map.js';
export * from './catalog/lifecycle.js';
export * from './catalog/validation.js';
export * from './catalog/freshness.js';
export * from './catalog/projection.js';
export * from './catalog/static-catalog.js';
export * from './catalog/catalog-index.js';

// Pure cycle engine, validation, materialization, transitions, tracking modes, household & bulk parsing
export * from './cycles/bilt.js';
export * from './cycles/dateUtils.js';
export * from './cycles/cycle-engine.js';
export * from './cycles/format-currency-date.js';
export * from './cycles/benefit-validation.js';
export * from './cycles/benefit-cycle.js';
export * from './cycles/benefit-cycle-materialization.js';
export * from './cycles/benefit-status-transitions.js';
export * from './cycles/benefit-tracking-modes.js';
export * from './cycles/cycle-ledger.js';
export * from './cycles/card-lifecycle.js';
export * from './cycles/household-players.js';
export * from './cycles/cardDisplayUtils.js';
export * from './cycles/bulk-card-parser.js';

// Statement reconciler (pure parser, matcher, credit families, pure-TS SHA-256)
export * from './reconciler/sha256.js';
export * from './reconciler/types.js';
export * from './reconciler/credit-families.js';
export * from './reconciler/parsing-primitives.js';
export * from './reconciler/parser.js';
export * from './reconciler/matcher.js';

// ICS calendar generation & posting buffers
export * from './ics/year-end-rescue.js';
export * from './ics/year-end-rescue-ics.js';
export * from './ics/expiring-ics.js';

// Repository contract, ledger.json v2.0 Zod schema, & reference InMemoryLedgerRepository
export * from './repository/ids.js';
export * from './repository/ledger-schema.js';
export * from './repository/types.js';
export * from './repository/merge.js';
export * from './repository/in-memory-repository.js';

// Domain services
export * from './services/selectors.js';
export * from './services/wallet-summary-service.js';
export * from './services/card-service.js';
export * from './services/benefit-service.js';
export * from './services/tracking-service.js';
export * from './services/reconcile-service.js';
export * from './services/ingest-service.js';
export * from './services/ics-service.js';
export * from './services/audit-service.js';
export * from './services/portability-service.js';
export * from './services/recommend-service.js';
export * from './services/issue-service.js';

// MCP server registration (16 tools + serverInfo with attribution)
export * from './mcp/server-info.js';
export * from './mcp/register-tools.js';
