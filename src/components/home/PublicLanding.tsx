// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import Link from 'next/link';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import SupportedCreditCards, { type SupportedCreditCardSummary } from '@/components/SupportedCreditCards';
import CardLookup from '@/components/home/CardLookup';
import CycleLedger from '@/components/home/CycleLedger';
import SignedInHomeRefresh from '@/components/home/SignedInHomeRefresh';
import FAQ from '@/components/FAQ';
import { buildYearEndRescue, chargeByDate, DEFAULT_POSTING_BUFFER_DAYS, isRescueSeason } from '@/lib/year-end-rescue';
import { PRIMARY_SITE_URL, SITE_NAME } from '@/lib/site';
import { buildFaqJsonLd } from '@/lib/faq-data';
import { getPublicStaticCards } from '@/lib/static-catalog';

export default function PublicLanding() {
  const publicCards = getPublicStaticCards();
  const publicBenefitCount = publicCards.reduce((total, card) => total + (card.benefits?.length ?? 0), 0);
  const now = new Date();
  const ledgerCard = publicCards.find((card) => card.catalogKey === 'card:american-express-platinum-card');
  const lookupCards = publicCards.map((card) => ({ name: card.name, issuer: card.issuer, credits: card.benefits.length }));
  const supportedCards: SupportedCreditCardSummary[] = publicCards.map((card) => ({
    id: card.id,
    name: card.name,
    issuer: card.issuer,
    annualFee: card.annualFee,
    imageUrl: card.imageUrl,
    benefits: card.benefits.map((benefit) => ({
      category: benefit.category,
      description: benefit.description,
      maxAmount: benefit.maxAmount,
    })),
  }));
  const rescueSummary = isRescueSeason(now)
    ? {
        year: now.getUTCFullYear(),
        count: buildYearEndRescue(publicCards, now.getUTCFullYear()).credits.length,
        chargeBy: chargeByDate(now.getUTCFullYear(), DEFAULT_POSTING_BUFFER_DAYS),
      }
    : null;

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SITE_NAME,
    description: 'Credit card benefit tracker. Track recurring credits, reset windows, loyalty expirations, and annual fee ROI without connecting bank accounts.',
    url: PRIMARY_SITE_URL,
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web Browser',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    creator: {
      '@type': 'Person',
      name: 'FantasyChen',
      url: 'https://github.com/FantasyChen',
    },
    featureList: [
      'Spreadsheet replacement for credit card benefits',
      'Recurring credit reset tracking',
      'Benefit usage guides',
      'Annual fee ROI analysis',
      'Loyalty expiration tracking',
      'Data import/export',
      'Open-source manual tracking',
    ],
    screenshot: `${PRIMARY_SITE_URL}/hero-image.jpg`,
  };

  return (
    <div>
      <SignedInHomeRefresh />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildFaqJsonLd()) }}
      />

      <section className="security-paper relative -mx-4 -mt-8 overflow-hidden border-b border-border">
        <div className="relative mx-auto max-w-7xl px-4 pb-14 pt-10 sm:px-6 lg:px-8 lg:pb-20 lg:pt-16">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-end">
            <div>
              <h1 className="font-display max-w-[16ch] text-4xl font-bold leading-[1.06] tracking-[-0.035em] text-foreground sm:text-5xl lg:text-6xl">
                Every credit you pay for, used before it resets.
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
                Perks Reminder replaces the benefits spreadsheet. It tracks every monthly, quarterly, half-year,
                anniversary, and multi-year window across {publicCards.length} cards, reminds you before each closes,
                and explains how to trigger the credit. Free forever, with no bank login.
              </p>
            </div>

            <div className="flex flex-col gap-4">
              <div className="grid gap-2.5 sm:flex sm:flex-wrap">
                <Link
                  href="/auth/signup?callbackUrl=%2Fcards%2Fnew"
                  className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                >
                  Start tracking free
                  <ArrowRightIcon className="ml-2 h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/expiring"
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  What expires Dec 31
                </Link>
              </div>
              <CardLookup cards={lookupCards} />
            </div>
          </div>

          {ledgerCard && (
            <div className="document-frame mt-10 rounded-2xl px-5 pb-10 pt-5 sm:mt-12 sm:px-7 sm:pt-6">
              <CycleLedger card={ledgerCard} now={now} />
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-muted-foreground">
            <span className="tabular">{publicCards.length} supported cards</span>
            <span className="tabular">{publicBenefitCount} tracked credits</span>
            <span>No Plaid or bank login</span>
            <Link href="/pricing" className="font-semibold text-visa underline-offset-4 hover:underline">
              $0 forever · Open source
            </Link>
          </div>
        </div>
      </section>

      {rescueSummary && (
        <section className="-mx-4 border-b border-border bg-card">
          <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full border border-stamp/25 bg-stamp-wash px-3 py-1 text-xs font-semibold text-stamp">
                <span className="h-1.5 w-1.5 rounded-full bg-stamp" aria-hidden="true" />
                Charge by Dec {rescueSummary.chargeBy.slice(8)}, {rescueSummary.year}
              </div>
              <h2 className="font-display mt-3 text-2xl leading-tight text-foreground sm:text-3xl">
                {rescueSummary.count} catalog credits close on Dec 31.
              </h2>
              <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">
                Statement credits count by post date, not purchase date. Pick the cards you carry to see what still needs to be charged before Jan 1.
              </p>
            </div>
            <Link
              href="/expiring"
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-stamp px-5 text-sm font-semibold text-stamp-foreground shadow-xs transition-colors hover:bg-stamp/90"
            >
              Open Year-End Rescue
              <ArrowRightIcon className="ml-2 h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      <section className="border-b border-border py-16">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:px-8">
          <div>
            <h2 className="font-display text-3xl leading-tight text-foreground sm:text-4xl">
              Built for a stack of premium cards
            </h2>
            <p className="mt-3 text-base leading-7 text-muted-foreground">
              The privacy of a spreadsheet, with exact reset math, reminders, and usage playbooks built in.
            </p>
            <div className="mt-6 flex flex-col gap-2.5 text-sm font-semibold">
              <Link href="/benefits/how-to-use" className="inline-flex items-center gap-1.5 text-primary underline-offset-4 hover:underline">
                Read the usage guides
                <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link href="/integrations/amex-sync/setup" className="inline-flex items-center gap-1.5 text-primary underline-offset-4 hover:underline">
                Local Amex &amp; Chase reader
                <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
          <dl className="divide-y divide-border border-y border-border">
            {[
              ['Exact Benefit Cycles', 'Calendar months, quarters, Jan–Jun and Jul–Dec halves, card anniversaries, and four- or five-year credits each reset on their own date, in UTC, the way issuers count them.'],
              ['How to use, not just how much', 'Every credit links to a usage guide explaining what qualifies, enrollment requirements, posting timing, and common failure modes.'],
              ['No bank connection', 'Never asks for bank credentials, Plaid links, card numbers, or transaction feeds. You stay in full control of your data.'],
              ['Every physical card stays distinct', 'Multiple copies of the same card stay separate with their own open dates, P1/P2 labels, last digits, ROI, and full JSON/CSV export.'],
            ].map(([term, detail]) => (
              <div key={term} className="grid gap-2 py-5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:gap-8">
                <dt className="text-sm font-semibold text-foreground">{term}</dt>
                <dd className="text-sm leading-6 text-muted-foreground">{detail}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <SupportedCreditCards cards={supportedCards} />
      <FAQ />
    </div>
  );
}
