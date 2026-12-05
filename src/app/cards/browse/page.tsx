// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import BrowseCatalogClient, { type BrowseCatalogCard } from '@/components/cards/BrowseCatalogClient';
import PageHeader from '@/components/ui/PageHeader';
import { PRIMARY_SITE_URL } from '@/lib/site';
import { calculateAnnualBenefitValue, getPublicStaticCards } from '@/lib/static-catalog';

export const metadata: Metadata = {
  title: 'Browse Credit Cards | Perks Reminder',
  description: 'Browse our complete catalog of credit cards with trackable benefits. Find cards from Chase, American Express, Capital One, Citi, and more.',
  keywords: [
    'credit cards',
    'credit card benefits',
    'Chase Sapphire',
    'Amex Platinum',
    'Capital One Venture',
    'credit card tracker',
  ],
  alternates: {
    canonical: '/cards/browse',
  },
};

export default async function BrowseCardsPage() {
  const predefinedCards = getPublicStaticCards();
  const issuers = Array.from(new Set(predefinedCards.map((card) => card.issuer))).sort();
  const totalBenefitCount = predefinedCards.reduce((total, card) => total + card.benefits.length, 0);

  const catalogCards: BrowseCatalogCard[] = predefinedCards.map((card) => ({
    id: card.id,
    name: card.name,
    issuer: card.issuer,
    annualFee: card.annualFee,
    imageUrl: card.imageUrl,
    benefitCount: card.benefits.length,
    totalAnnualValue: card.benefits.reduce(
      (total, benefit) =>
        total + calculateAnnualBenefitValue(benefit.maxAmount, benefit.frequency, benefit.fixedCycleDurationMonths),
      0
    ),
  }));

  const itemListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Supported credit cards in Perks Reminder',
    itemListElement: predefinedCards.map((card, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: `${PRIMARY_SITE_URL}/cards/browse/${encodeURIComponent(card.name)}`,
      name: card.name,
    })),
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd) }}
      />
      <PageHeader
        title="Browse Credit Cards"
        description={`Explore ${predefinedCards.length} supported cards with trackable benefits. Sign in to add cards to your wallet and track every cycle.`}
      >
        <div className="flex flex-wrap items-center gap-5 text-sm tabular">
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-bold text-primary">{predefinedCards.length}</span>
            <span className="text-muted-foreground">Cards</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-bold text-primary">{issuers.length}</span>
            <span className="text-muted-foreground">Issuers</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-bold text-primary">{totalBenefitCount}</span>
            <span className="text-muted-foreground">Benefits</span>
          </div>
        </div>
      </PageHeader>

      <BrowseCatalogClient cards={catalogCards} issuers={issuers} />

      <div className="mt-14 rounded-2xl border border-border bg-card p-8 text-center shadow-xs">
        <h2 className="font-display text-2xl text-foreground">
          Start Tracking Your Benefits
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
          Create a free account to add these cards to your wallet, reconcile statements, and get reminded before any credit resets.
        </p>
        <Link
          href="/auth/signup?callbackUrl=%2Fcards%2Fnew"
          className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
        >
          Get Started Free
          <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
