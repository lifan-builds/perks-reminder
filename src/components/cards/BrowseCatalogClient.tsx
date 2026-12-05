// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import CardImageWell from '@/components/ui/CardImageWell';
import { cn } from '@/lib/utils';

export interface BrowseCatalogCard {
  id: string;
  name: string;
  issuer: string;
  annualFee: number;
  imageUrl: string | null;
  benefitCount: number;
  totalAnnualValue: number;
}

function formatWholeCurrency(value: number): string {
  const rounded = Math.round(value);
  return `$${Math.abs(rounded).toLocaleString('en-US')}`;
}

export default function BrowseCatalogClient({
  cards,
  issuers,
}: {
  cards: BrowseCatalogCard[];
  issuers: string[];
}) {
  const [search, setSearch] = useState('');
  const [selectedIssuer, setSelectedIssuer] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'issuer' | 'value' | 'net' | 'fee'>('issuer');

  const issuerCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const card of cards) {
      counts.set(card.issuer, (counts.get(card.issuer) ?? 0) + 1);
    }
    return counts;
  }, [cards]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = cards.filter((card) => {
      if (selectedIssuer !== 'ALL' && card.issuer !== selectedIssuer) return false;
      if (!q) return true;
      return (
        card.name.toLowerCase().includes(q) ||
        card.issuer.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'value') {
      return [...list].sort((a, b) => b.totalAnnualValue - a.totalAnnualValue || a.name.localeCompare(b.name));
    }
    if (sortBy === 'net') {
      return [...list].sort((a, b) => (b.totalAnnualValue - b.annualFee) - (a.totalAnnualValue - a.annualFee));
    }
    if (sortBy === 'fee') {
      return [...list].sort((a, b) => a.annualFee - b.annualFee || b.totalAnnualValue - a.totalAnnualValue);
    }
    return list;
  }, [cards, search, selectedIssuer, sortBy]);

  const groupedByIssuer = useMemo(() => {
    if (sortBy !== 'issuer') {
      return [['Matching cards', filtered] as const];
    }
    const groups = new Map<string, BrowseCatalogCard[]>();
    for (const card of filtered) {
      const existing = groups.get(card.issuer) ?? [];
      existing.push(card);
      groups.set(card.issuer, existing);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered, sortBy]);

  return (
    <div className="space-y-8">
      <div className="space-y-3 rounded-xl border border-border bg-card p-3.5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <MagnifyingGlassIcon
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by card name or issuer..."
              aria-label="Search credit cards"
              className="h-10 w-full rounded-lg border border-input bg-background pl-10 pr-4 text-base text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25 sm:text-sm"
            />
          </div>
          <label htmlFor="browse-sort" className="sr-only">Sort cards</label>
          <select
            id="browse-sort"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as typeof sortBy)}
            className="h-10 rounded-lg border border-input bg-background px-3 text-sm font-medium text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/25"
          >
            <option value="issuer">Group by issuer</option>
            <option value="value">Highest credit value</option>
            <option value="net">Best net value</option>
            <option value="fee">Lowest annual fee</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by issuer">
          <button
            type="button"
            aria-pressed={selectedIssuer === 'ALL'}
            onClick={() => setSelectedIssuer('ALL')}
            className={cn(
              'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
              selectedIssuer === 'ALL'
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            <span>All</span>
            <span className="tabular opacity-75">{cards.length}</span>
          </button>
          {issuers.map((issuer) => {
            const active = selectedIssuer === issuer;
            return (
              <button
                key={issuer}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedIssuer(active ? 'ALL' : issuer)}
                className={cn(
                  'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <span>{issuer}</span>
                <span className="tabular opacity-75">{issuerCounts.get(issuer) ?? 0}</span>
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <p className="text-base font-semibold text-foreground">No matching cards</p>
          <p className="mt-1 text-sm text-muted-foreground">Try a different card name or clear the issuer filter.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSelectedIssuer('ALL');
            }}
            className="mt-4 inline-flex min-h-9 items-center rounded-lg border border-border bg-background px-4 text-sm font-semibold text-foreground hover:bg-muted"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="space-y-12">
          {groupedByIssuer.map(([heading, issuerCards]) => (
            <section key={heading} id={heading.toLowerCase().replace(/\s+/g, '-')}>
              <div className="mb-5 flex items-baseline justify-between gap-3 border-b border-border pb-2.5">
                <h2 className="text-xl font-semibold tracking-tight text-foreground">
                  {heading}
                </h2>
                <span className="text-xs font-medium text-muted-foreground tabular">
                  {issuerCards.length} {issuerCards.length === 1 ? 'card' : 'cards'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                {issuerCards.map((card, index) => {
                  const netValue = Math.round(card.totalAnnualValue - card.annualFee);
                  return (
                    <Link
                      key={card.id}
                      href={`/cards/browse/${encodeURIComponent(card.name)}`}
                      className="group block h-full"
                    >
                      <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs transition-all duration-150 hover:border-primary/40 hover:shadow-md hover:shadow-black/5">
                        <CardImageWell
                          imageUrl={card.imageUrl}
                          alt={card.name}
                          issuer={card.issuer}
                          priority={index < 6}
                          className="rounded-none border-x-0 border-t-0"
                          sizes="220px"
                        />

                        <div className="flex flex-1 flex-col p-5">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-base font-semibold leading-snug text-foreground transition-colors group-hover:text-primary">
                              {card.name}
                            </h3>
                          </div>

                          <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                            <span className="text-muted-foreground tabular">
                              ${card.annualFee.toLocaleString('en-US')} annual fee
                            </span>
                            <span className="inline-flex items-center rounded-full bg-accent px-2.5 py-0.5 font-semibold text-foreground tabular">
                              {card.benefitCount} {card.benefitCount === 1 ? 'benefit' : 'benefits'}
                            </span>
                          </div>

                          <div className="mt-auto pt-4">
                            <div className="space-y-1.5 border-t border-border/70 pt-3 text-sm tabular">
                              <div className="flex items-center justify-between">
                                <span className="text-muted-foreground">Potential value</span>
                                <span className="font-semibold text-visa">
                                  {formatWholeCurrency(card.totalAnnualValue)}/yr
                                </span>
                              </div>
                              {card.annualFee > 0 && (
                                <div className="flex items-center justify-between">
                                  <span className="text-muted-foreground">Net vs. fee</span>
                                  <span
                                    className={cn(
                                      'font-semibold',
                                      netValue >= 0 ? 'text-visa' : 'text-stamp'
                                    )}
                                  >
                                    {netValue >= 0 ? '+' : '−'}
                                    {formatWholeCurrency(netValue)}/yr
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
