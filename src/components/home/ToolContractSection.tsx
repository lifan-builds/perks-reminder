// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useMemo, useState } from 'react';
import { ChevronDownIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';

export interface StaticCatalogPreviewBenefit {
  catalogKey: string;
  description: string;
  category: string;
  maxAmount: number;
  frequency: string;
  usageGuideTitle: string | null;
}

export interface StaticCatalogPreviewCard {
  catalogKey: string;
  name: string;
  issuer: string;
  annualFee: number;
  benefits: StaticCatalogPreviewBenefit[];
}

export interface ToolContractSectionProps {
  catalogCards: readonly StaticCatalogPreviewCard[];
  cardCount: number;
  benefitCount: number;
  usageGuideCount: number;
  catalogVersion: string;
}

type ToolModeBadge = 'Read' | 'Write' | 'Undo';
type ToolFilter = 'all' | 'read' | 'write';

interface McpToolSpec {
  name: string;
  mode: ToolModeBadge;
  idempotent: boolean;
  purpose: string;
}

const MCP_TOOLS: readonly McpToolSpec[] = [
  {
    name: 'list_catalog',
    mode: 'Read',
    idempotent: true,
    purpose: 'Browse or search cards, statement credits, and issuer update metadata.',
  },
  {
    name: 'get_benefit_guide',
    mode: 'Read',
    idempotent: true,
    purpose: 'Fetch enrollment rules, posting buffers, and tips across 34 usage guides.',
  },
  {
    name: 'get_wallet_summary',
    mode: 'Read',
    idempotent: true,
    purpose: 'Read current-cycle benefits, claimed vs. remaining value, annual-fee ROI, and expiring credits.',
  },
  {
    name: 'add_cards',
    mode: 'Write',
    idempotent: false,
    purpose: 'Add cards from shorthand ("plat x2, csr, aspire") or structured input and create active cycles.',
  },
  {
    name: 'update_card',
    mode: 'Write',
    idempotent: true,
    purpose: 'Update nicknames, P1/P2 labels, opened dates, annual-fee or welcome-bonus deadlines, or notes.',
  },
  {
    name: 'delete_card',
    mode: 'Write',
    idempotent: false,
    purpose: 'Remove a card while keeping a full snapshot in the audit log for 1-click undo.',
  },
  {
    name: 'set_benefit_usage',
    mode: 'Write',
    idempotent: true,
    purpose: 'Update one credit cleanly; asks for clarification instead of guessing on duplicate cards.',
  },
  {
    name: 'batch_set_benefit_usage',
    mode: 'Write',
    idempotent: true,
    purpose: 'Apply multiple perk updates together in one transaction with a single undoable audit entry.',
  },
  {
    name: 'set_tracking_mode',
    mode: 'Write',
    idempotent: true,
    purpose: 'Mark perks as Track, Auto-claim, or Ignore across future cycles without overwriting manual edits.',
  },
  {
    name: 'manage_custom_benefit',
    mode: 'Write',
    idempotent: false,
    purpose: 'Track custom retention offers, free night certificates, or non-catalog credits.',
  },
  {
    name: 'reconcile_statement_lines',
    mode: 'Write',
    idempotent: true,
    purpose: 'Match pasted statement lines or CSV/PDFs to open perks with SHA-256 duplicate protection.',
  },
  {
    name: 'export_expiring_ics',
    mode: 'Read',
    idempotent: true,
    purpose: 'Export calendar reminders (.ics) timed 4–7 days before credit cutoffs so charges post in time.',
  },
  {
    name: 'undo_audit_entry',
    mode: 'Undo',
    idempotent: true,
    purpose: 'List recent changes or roll back any edit in one call by restoring its exact previous state.',
  },
  {
    name: 'ingest_benefit_status',
    mode: 'Write',
    idempotent: true,
    purpose: 'Turn free-form notes, spreadsheets, screenshots, or statement lines into one atomic batch update.',
  },
];

const QUICK_ISSUERS = ['All', 'American Express', 'Chase', 'Capital One', 'Citi', 'Bilt'] as const;

function modeBadgeClass(mode: ToolModeBadge): string {
  if (mode === 'Read') {
    return 'bg-secondary text-muted-foreground';
  }
  if (mode === 'Undo') {
    return 'bg-foil-wash text-foil';
  }
  return 'bg-brand-wash text-brand-text';
}

function formatFrequency(freq: string): string {
  return freq
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function ToolContractSection({
  catalogCards,
  cardCount,
  benefitCount,
  usageGuideCount,
  catalogVersion,
}: ToolContractSectionProps) {
  const [toolFilter, setToolFilter] = useState<ToolFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [issuerFilter, setIssuerFilter] = useState<string>('All');
  const [expandedCardKey, setExpandedCardKey] = useState<string>('');
  const [showAllCards, setShowAllCards] = useState(false);

  const readCount = MCP_TOOLS.filter((tool) => tool.mode === 'Read').length;
  const writeCount = MCP_TOOLS.length - readCount;

  const filteredTools = useMemo(() => {
    if (toolFilter === 'read') {
      return MCP_TOOLS.filter((tool) => tool.mode === 'Read');
    }
    if (toolFilter === 'write') {
      return MCP_TOOLS.filter((tool) => tool.mode !== 'Read');
    }
    return MCP_TOOLS;
  }, [toolFilter]);

  const filteredCards = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const tokens = query ? query.split(/\s+/).filter(Boolean) : [];

    return catalogCards.filter((card) => {
      if (issuerFilter !== 'All' && card.issuer !== issuerFilter) {
        return false;
      }
      if (tokens.length === 0) {
        return true;
      }
      const haystack = [
        card.name,
        card.issuer,
        card.catalogKey,
        ...card.benefits.flatMap((b) => [
          b.description,
          b.category,
          b.usageGuideTitle ?? '',
          b.catalogKey,
        ]),
      ]
        .join(' ')
        .toLowerCase();

      return tokens.every((token) => {
        if (token === 'amex' && haystack.includes('american express')) return true;
        if (token === 'plat' && haystack.includes('platinum')) return true;
        if (token === 'csr' && card.catalogKey === 'card:csr') return true;
        return haystack.includes(token);
      });
    });
  }, [catalogCards, issuerFilter, searchQuery]);

  const visibleCards = showAllCards ? filteredCards : filteredCards.slice(0, 8);

  return (
    <section id="catalog" className="scroll-mt-20 border-t border-border py-16 sm:py-24">
      {/* Consumer-first Catalog Explorer */}
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl leading-tight tracking-[-0.025em] text-foreground sm:text-3xl">
              {cardCount} U.S. cards and {benefitCount} statement credits built in
            </h2>
            <p className="mt-2 max-w-2xl text-[0.9375rem] leading-6 text-muted-foreground">
              Every card comes with verified reset schedules, annual fees, and {usageGuideCount}{' '}
              step-by-step usage guides—searchable right here or by your agent offline.
            </p>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            Catalog updated {catalogVersion}
          </span>
        </div>

        {/* Clean Notion-style search + issuer pills + expandable card list */}
        <div className="surface-card mt-8 overflow-hidden">
          <div className="border-b border-border bg-secondary/40 p-4 sm:p-5">
            <div className="relative">
              <MagnifyingGlassIcon
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                  setShowAllCards(false);
                }}
                aria-label="Search static card catalog"
                placeholder="Search cards or credits (Amex Platinum, Sapphire Reserve, Venture X, Uber...)"
                className="w-full rounded-xl border border-border bg-card py-2.5 pr-4 pl-10 text-base text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none sm:text-sm"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_ISSUERS.map((issuer) => {
                  const active = issuerFilter === issuer;
                  return (
                    <button
                      key={issuer}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setIssuerFilter(issuer);
                        setShowAllCards(false);
                      }}
                      className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-card text-muted-foreground hover:bg-secondary hover:text-foreground border border-border'
                      }`}
                    >
                      {issuer === 'American Express' ? 'Amex' : issuer}
                    </button>
                  );
                })}
              </div>

              <span className="text-xs text-muted-foreground tabular-nums">
                Showing {visibleCards.length} of {filteredCards.length} cards
              </span>
            </div>
          </div>

          {visibleCards.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-muted-foreground">
              No cards matched &ldquo;{searchQuery}&rdquo;. Try searching by issuer or perk name
              (for example, Amex, Chase, dining, or lounge).
            </div>
          ) : (
            <div className="divide-y divide-border">
              {visibleCards.map((card) => {
                const isExpanded = expandedCardKey === card.catalogKey;
                return (
                  <div key={card.catalogKey} className="bg-card">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCardKey(isExpanded ? '' : card.catalogKey)
                      }
                      aria-expanded={isExpanded}
                      className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-secondary/45 sm:px-5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-sm font-semibold text-foreground">
                            {card.name}
                          </span>
                          <span className="text-xs text-muted-foreground">{card.issuer}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                          {card.benefits.length}{' '}
                          {card.benefits.length === 1 ? 'tracked perk' : 'tracked perks'}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <span className="text-sm font-medium text-foreground tabular-nums">
                          ${card.annualFee}/yr
                        </span>
                        <ChevronDownIcon
                          className={`h-4 w-4 text-muted-foreground transition-transform ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-border/70 bg-secondary/35 px-4 py-3.5 sm:px-5">
                        <ul className="divide-y divide-border/60">
                          {card.benefits.map((benefit) => (
                            <li
                              key={benefit.catalogKey}
                              className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                            >
                              <div className="min-w-0">
                                <div className="text-sm text-foreground">
                                  {benefit.description}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                                  <span>{formatFrequency(benefit.frequency)}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{benefit.category}</span>
                                  {benefit.usageGuideTitle && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-brand-text">
                                        Guide: {benefit.usageGuideTitle}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                              <div className="shrink-0 text-sm font-semibold text-visa tabular-nums">
                                {benefit.maxAmount > 0 ? `$${benefit.maxAmount}` : 'Perk'}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {filteredCards.length > 8 && (
            <div className="border-t border-border bg-secondary/35 px-4 py-3 text-center sm:px-5">
              <button
                type="button"
                onClick={() => setShowAllCards((open) => !open)}
                className="btn-secondary !min-h-8 cursor-pointer !px-3.5 !py-1 !text-xs"
              >
                {showAllCards
                  ? 'Show fewer cards'
                  : `Show all ${filteredCards.length} cards`}
              </button>
            </div>
          )}
        </div>

        {/* Under the hood: 14 deterministic MCP tools (calm, scannable, consumer-grade table) */}
        <div id="tools" className="scroll-mt-24 pt-16 sm:pt-20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h3 className="font-display text-xl font-semibold tracking-[-0.02em] text-foreground sm:text-2xl">
                14 deterministic tools under the hood
              </h3>
              <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">
                Your agent talks naturally while our open-source MCP server handles exact cycle
                math, statement matching, calendar exports, and instant rollback.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 rounded-xl bg-secondary p-1 self-start sm:self-auto">
              {(
                [
                  { id: 'all', label: `All (${MCP_TOOLS.length})` },
                  { id: 'read', label: `Read (${readCount})` },
                  { id: 'write', label: `Write (${writeCount})` },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setToolFilter(option.id)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    toolFilter === option.id
                      ? 'bg-card text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="surface-card mt-5 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                    <th scope="col" className="px-4 py-3 sm:px-5">
                      Tool
                    </th>
                    <th scope="col" className="hidden px-4 py-3 md:table-cell">
                      Type
                    </th>
                    <th scope="col" className="hidden px-4 py-3 md:table-cell sm:px-5">
                      What it does
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredTools.map((tool) => (
                    <tr
                      key={tool.name}
                      className="transition-colors hover:bg-secondary/30"
                    >
                      <td className="px-4 py-3.5 align-top sm:px-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 md:block">
                          <code className="font-mono text-[0.8125rem] font-medium text-foreground">
                            {tool.name}
                          </code>
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[0.7rem] font-medium md:hidden ${modeBadgeClass(tool.mode)}`}
                          >
                            {tool.mode}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-muted-foreground md:hidden">
                          {tool.purpose}
                        </p>
                      </td>
                      <td className="hidden px-4 py-3.5 align-top md:table-cell">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${modeBadgeClass(tool.mode)}`}
                        >
                          {tool.mode}
                        </span>
                      </td>
                      <td className="hidden px-4 py-3.5 align-top text-sm leading-6 text-muted-foreground md:table-cell sm:px-5">
                        {tool.purpose}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
