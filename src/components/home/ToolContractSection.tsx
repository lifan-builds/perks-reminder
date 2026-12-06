// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useMemo, useState } from 'react';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';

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
    purpose:
      'Browse or search cards, statement credits, and lifecycle metadata (lastVerifiedAt, sunsetAfter, upcomingChanges).',
  },
  {
    name: 'get_benefit_guide',
    mode: 'Read',
    idempotent: true,
    purpose:
      'Fetch qualification rules, enrollment steps, posting-lag buffers, and failure modes across all 34 usage guides.',
  },
  {
    name: 'get_wallet_summary',
    mode: 'Read',
    idempotent: true,
    purpose:
      'Read materialized current-cycle benefits, claimed vs. remaining USD, annual-fee ROI, and expiring credits.',
  },
  {
    name: 'add_cards',
    mode: 'Write',
    idempotent: false,
    purpose:
      'Add one or more physical cards via shorthand ("plat x2, csr, aspire") or structured cards[] and materialize active cycles.',
  },
  {
    name: 'update_card',
    mode: 'Write',
    idempotent: true,
    purpose:
      'Update nicknames, P1/P2 labels, opened dates, annual-fee or SUB deadlines, lifecycleStatus, or timeline events.',
  },
  {
    name: 'delete_card',
    mode: 'Write',
    idempotent: false,
    purpose:
      'Remove a card while capturing its full pre-deletion snapshot in the audit log for 1-call undo.',
  },
  {
    name: 'set_benefit_usage',
    mode: 'Write',
    idempotent: true,
    purpose:
      'Single-call deterministic cycle update; returns AMBIGUOUS_CARD or AMBIGUOUS_BENEFIT rather than guessing.',
  },
  {
    name: 'batch_set_benefit_usage',
    mode: 'Write',
    idempotent: true,
    purpose:
      'Atomically apply multiple perk updates in one transaction under a single undoable auditId.',
  },
  {
    name: 'set_tracking_mode',
    mode: 'Write',
    idempotent: true,
    purpose:
      'Set cycle-independent TRACK, AUTO_CLAIM, or IGNORE rules without overwriting manual user edits.',
  },
  {
    name: 'manage_custom_benefit',
    mode: 'Write',
    idempotent: false,
    purpose:
      'Create or delete custom retention offers, certificates, or non-catalog credits tracked alongside standard perks.',
  },
  {
    name: 'reconcile_statement_lines',
    mode: 'Write',
    idempotent: true,
    purpose:
      'Match CSV/PDF or pasted statement credits to open perks and deduplicate replays via SHA-256 lineFingerprint.',
  },
  {
    name: 'export_expiring_ics',
    mode: 'Read',
    idempotent: true,
    purpose:
      'Generate an RFC 5545 .ics calendar of safe-by charge deadlines (4-day default / 7-day slow-posting floor).',
  },
  {
    name: 'undo_audit_entry',
    mode: 'Undo',
    idempotent: true,
    purpose:
      'List recent ledger mutations or revert any prior auditId by restoring its before snapshot with a compensating audit row.',
  },
  {
    name: 'ingest_benefit_status',
    mode: 'Write',
    idempotent: true,
    purpose:
      'Convert free-form card notes, spreadsheets, screenshots, or statement lines into one idempotent, single-auditId batch write.',
  },
];

const QUICK_ISSUERS = ['All', 'American Express', 'Chase', 'Capital One', 'Citi', 'Bilt'] as const;

function modeBadgeClass(mode: ToolModeBadge): string {
  if (mode === 'Read') {
    return 'border-border bg-background text-muted-foreground';
  }
  if (mode === 'Undo') {
    return 'border-stamp/60 bg-stamp-wash text-stamp-text';
  }
  return 'border-foreground/30 bg-primary text-primary-foreground';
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
  const [expandedCardKey, setExpandedCardKey] = useState<string>(
    catalogCards.find((card) => card.catalogKey === 'card:american-express-platinum-card')
      ?.catalogKey ??
      catalogCards[0]?.catalogKey ??
      '',
  );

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

  const visibleCards = filteredCards.slice(0, 7);

  return (
    <section id="tools" className="scroll-mt-20 border-b border-border py-12 sm:py-16">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-display text-2xl leading-tight tracking-tight text-foreground sm:text-3xl">
            Fourteen MCP tools, one static catalog
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Persistent benefit memory, rules, and reset clocks shared across stdio MCP, portable{' '}
            <code className="rounded-[2px] bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
              SKILL.md
            </code>
            , and Web sync—backed by an Apache-2.0 catalog of {cardCount} cards, {benefitCount}{' '}
            statement credits, and {usageGuideCount} usage guides.
          </p>
        </div>

        <div className="font-mono text-xs text-muted-foreground tabular-nums">
          CATALOG REV {catalogVersion}
        </div>
      </div>

      {/* Asymmetric two-pane ledger: 14-tool specification table + live static catalog lookup */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.85fr)] lg:items-start">
        {/* Left: 14-tool MCP specification table */}
        <div className="tensegrity-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/60 px-4 py-2.5">
            <div className="font-mono text-xs font-semibold text-foreground">
              MCP TOOL SPECIFICATION
            </div>
            <div
              role="group"
              aria-label="Filter MCP tools by operation type"
              className="inline-flex items-center gap-1"
            >
              {(
                [
                  { id: 'all', label: `All (${MCP_TOOLS.length})` },
                  { id: 'read', label: `Read (${readCount})` },
                  { id: 'write', label: `Write (${writeCount})` },
                ] as const
              ).map((option) => {
                const active = toolFilter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setToolFilter(option.id)}
                    className={`inline-flex min-h-8 cursor-pointer items-center rounded-[2px] border px-2.5 font-mono text-[0.72rem] transition-colors ${
                      active
                        ? 'border-stamp bg-primary font-semibold text-primary-foreground'
                        : 'border-border bg-card text-muted-foreground hover:border-foreground/50 hover:text-foreground'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mobile (< md): stacked single-column contract rows with zero horizontal clipping */}
          <ul role="list" className="divide-y divide-hairline md:hidden">
            {filteredTools.map((tool) => (
              <li key={tool.name} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-foreground break-all">
                    {tool.name}
                  </span>
                  <span
                    className={`inline-flex shrink-0 items-center rounded-[2px] border px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold ${modeBadgeClass(
                      tool.mode,
                    )}`}
                  >
                    {tool.mode}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                  <span>{tool.purpose}</span>
                  {tool.idempotent && (
                    <span className="ml-1.5 inline-block font-mono text-[0.6875rem] text-foreground/75">
                      [idempotent]
                    </span>
                  )}
                </p>
              </li>
            ))}
          </ul>

          {/* Desktop (>= md): 3-column MCP tool specification table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-background/35">
                  <th scope="col" className="field-label px-4 py-2.5">
                    Tool
                  </th>
                  <th scope="col" className="field-label px-3 py-2.5">
                    Mode
                  </th>
                  <th scope="col" className="field-label px-4 py-2.5">
                    Contract
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {filteredTools.map((tool) => (
                  <tr
                    key={tool.name}
                    className="transition-colors hover:bg-background/55"
                  >
                    <td className="px-4 py-2.5 align-top font-mono text-xs font-semibold text-foreground whitespace-nowrap">
                      {tool.name}
                    </td>
                    <td className="px-3 py-2.5 align-top whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-[2px] border px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold ${modeBadgeClass(
                          tool.mode,
                        )}`}
                      >
                        {tool.mode}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 align-top text-xs leading-5 text-muted-foreground">
                      <span>{tool.purpose}</span>
                      {tool.idempotent && (
                        <span className="ml-1.5 inline-block font-mono text-[0.6875rem] text-foreground/70">
                          [idempotent]
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Static catalog lookup preview directly from @perks-reminder/core */}
        <div className="tensegrity-panel flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-border bg-background/60 px-4 py-2.5">
            <span className="font-mono text-xs font-semibold text-foreground">
              STATIC CATALOG LOOKUP
            </span>
            <a
              href="/catalog.json"
              className="font-mono text-[0.72rem] text-muted-foreground underline decoration-border transition-colors hover:text-foreground hover:decoration-stamp"
            >
              /catalog.json
            </a>
          </div>

          <div className="border-b border-border p-3.5">
            <label htmlFor="landing-catalog-search" className="sr-only">
              Search static card catalog
            </label>
            <div className="relative">
              <MagnifyingGlassIcon
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="landing-catalog-search"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder={`Search ${cardCount} cards, ${benefitCount} perks, ${usageGuideCount} guides…`}
                className="min-h-10 w-full rounded-[2px] border border-border bg-background pr-3 pl-9 font-mono text-base text-foreground placeholder:text-muted-foreground focus:border-stamp focus:outline-none sm:text-xs"
              />
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1">
              {QUICK_ISSUERS.map((issuer) => {
                const active = issuerFilter === issuer;
                return (
                  <button
                    key={issuer}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setIssuerFilter(issuer)}
                    className={`cursor-pointer rounded-[2px] border px-2 py-1 font-mono text-[0.6875rem] transition-colors ${
                      active
                        ? 'border-stamp bg-stamp-wash font-semibold text-stamp-text'
                        : 'border-hairline bg-background/60 text-muted-foreground hover:border-foreground/50 hover:text-foreground'
                    }`}
                  >
                    {issuer === 'American Express' ? 'Amex' : issuer}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center justify-between font-mono text-[0.6875rem] text-muted-foreground tabular-nums">
              <span>
                {filteredCards.length} of {cardCount} cards matched
              </span>
              <span>ZERO DB · IN-MEMORY</span>
            </div>
          </div>

          {visibleCards.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-xs font-medium text-foreground">No catalog cards matched.</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setIssuerFilter('All');
                }}
                className="mt-2 cursor-pointer font-mono text-xs text-stamp-text underline underline-offset-4"
              >
                Reset search
              </button>
            </div>
          ) : (
            <ul role="list" className="divide-y divide-hairline">
              {visibleCards.map((card) => {
                const expanded = expandedCardKey === card.catalogKey;
                const trackedTotal = card.benefits.reduce((sum, b) => sum + b.maxAmount, 0);

                return (
                  <li key={card.catalogKey} className="bg-card">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() =>
                        setExpandedCardKey((current) =>
                          current === card.catalogKey ? '' : card.catalogKey,
                        )
                      }
                      className="flex w-full cursor-pointer items-start justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-background/60"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`tensegrity-node ${expanded ? 'tensegrity-node-active' : ''}`}
                            aria-hidden="true"
                          />
                          <span className="truncate text-xs font-semibold text-foreground">
                            {card.name}
                          </span>
                        </div>
                        <div className="mt-1 pl-4 font-mono text-[0.6875rem] text-muted-foreground">
                          {card.issuer} · {card.benefits.length} tracked perks
                          {trackedTotal > 0 ? ` · $${trackedTotal.toLocaleString('en-US')} cap` : ''}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-foreground">
                        ${card.annualFee} AF
                      </span>
                    </button>

                    {expanded && (
                      <div className="border-t border-hairline bg-background/45 px-4 py-3">
                        <div className="font-mono text-[0.6875rem] text-muted-foreground break-all">
                          {card.catalogKey}
                        </div>
                        {card.benefits.length === 0 ? (
                          <p className="mt-2 text-xs text-muted-foreground">
                            No recurring statement credits in catalog; supports custom retention or
                            spend perks via <code className="font-mono">manage_custom_benefit</code>.
                          </p>
                        ) : (
                          <ul className="mt-2.5 divide-y divide-hairline border-t border-hairline">
                            {card.benefits.slice(0, 5).map((benefit) => (
                              <li
                                key={benefit.catalogKey}
                                className="flex items-start justify-between gap-2 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="text-foreground leading-5">
                                    {benefit.description}
                                  </div>
                                  <div className="mt-0.5 font-mono text-[0.6875rem] text-muted-foreground">
                                    {benefit.frequency}
                                    {benefit.usageGuideTitle
                                      ? ` · Guide: ${benefit.usageGuideTitle}`
                                      : ''}
                                  </div>
                                </div>
                                <span className="shrink-0 font-mono text-[0.72rem] font-semibold tabular-nums text-visa">
                                  {benefit.maxAmount > 0 ? `$${benefit.maxAmount}` : 'Perk'}
                                </span>
                              </li>
                            ))}
                            {card.benefits.length > 5 && (
                              <li className="pt-2 font-mono text-[0.6875rem] text-muted-foreground">
                                +{card.benefits.length - 5} more credits in /catalog.json
                              </li>
                            )}
                          </ul>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {filteredCards.length > visibleCards.length && (
            <div className="border-t border-border bg-background/50 px-4 py-2.5 font-mono text-[0.7rem] text-muted-foreground">
              Showing first {visibleCards.length} of {filteredCards.length} matches — narrow by card
              name, issuer, or credit keyword.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
