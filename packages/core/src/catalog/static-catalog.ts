// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { isBiltCard } from '../cycles/bilt.js';
import { inferBenefitUsageWaySlug } from './benefit-usage-matching.js';
import { americanExpressCardCatalog } from './american-express-card-catalog.js';
import { getCardEarnProfile, type CardEarnProfile } from './earn-rates.js';
import {
  catalogDay,
  type CatalogBenefitPatch,
  type CatalogCardPatch,
  type CatalogIsoDate,
  type CatalogLifecycleMetadata,
  type CatalogScheduledChange,
} from './lifecycle.js';
import { projectCatalog, type CatalogSource, type ResolvedCatalog } from './projection.js';

export type StaticBenefitFrequency = 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY' | 'ONE_TIME';
export type StaticBenefitCycleAlignment = 'CARD_ANNIVERSARY' | 'CALENDAR_FIXED';

export interface StaticPredefinedBenefit extends CatalogLifecycleMetadata<CatalogBenefitPatch> {
  catalogKey: string;
  parentCatalogKey: string;
  productKey?: string;
  creditFamilyKey?: string;
  periodKey?: string;
  replacesCatalogKey?: string;
  category: string;
  description: string;
  usageTips?: readonly string[];
  /** Issuer-specific reset when the standard anniversary is only an estimate. */
  cycleRuleLabel?: string;
  /** A product change for new applicants can leave existing accounts on earlier terms. */
  sunsetScope?: 'NEW_ACCOUNTS';
  /** A balance can outlive the cycle in which it was issued. */
  balanceExpiry?: 'MONTH_END_12_MONTHS_AFTER_EARNING';
  percentage: number;
  maxAmount: number;
  frequency: StaticBenefitFrequency;
  cycleAlignment?: StaticBenefitCycleAlignment;
  fixedCycleStartMonth?: number;
  fixedCycleDurationMonths?: number;
  occurrencesInCycle?: number;
}

export interface StaticPredefinedCard extends CatalogLifecycleMetadata<CatalogCardPatch> {
  catalogKey: string;
  productKey?: string;
  name: string;
  issuer: string;
  annualFee: number;
  imageUrl: string | null;
  benefits: readonly StaticPredefinedBenefit[];
  earnProfile?: CardEarnProfile;
}

export interface RetiredCatalogBenefit extends StaticPredefinedBenefit {
  cardCatalogKey: string;
  retiredAt: string;
  replacedByCatalogKey?: string;
  retirementReason?: string;
}

export interface CatalogTransitionEntry {
  oldCatalogKey: string;
  newCatalogKey: string;
  cardCatalogKey: string;
  reason: string;
}

export interface StaticBenefitUsageWay {
  title: string;
  slug: string;
  description: string;
  category: string;
  content: string;
  tips: readonly string[];
  upcomingChanges?: readonly CatalogScheduledChange<{ content?: string; tips?: readonly string[] }>[];
}

export interface PublicStaticBenefit extends StaticPredefinedBenefit {
  id: string;
  usageWay: Pick<StaticBenefitUsageWay, 'slug' | 'title'> | null;
}

export interface PublicStaticCard extends Omit<StaticPredefinedCard, 'benefits'> {
  id: string;
  benefits: PublicStaticBenefit[];
  updatedAt: string;
}

export const STATIC_CATALOG_UPDATED_AT = '2026-12-21';

const sapphireAnnualTravelTips = [
  'Pay for eligible travel with your Sapphire Reserve card. You can book directly or through Chase Travel.',
  'Chase automatically applies up to $300 in statement credits each account anniversary year.',
] as const;
const sapphireSelectHotelTips = [
  'Book a participating hotel through Chase Travel and choose Pay Now at checkout.',
  'Prepay for at least two nights with your Sapphire Reserve card.',
] as const;

const biltOfferTerms = 'https://www.bilt.com/terms/bilt-card-offer-terms';
const biltHotelTips = [
  'Use your Bilt card to book at least two nights through Bilt Travel and select the credit at checkout.',
  'The merchant must process the booking before 11:59 p.m. Pacific on June 30 or December 31. Check your Bilt anniversary before booking in 2027.',
] as const;
const biltObsidianHotel = {
  issuerSourceUrl: biltOfferTerms,
  sunsetAfter: '2026-12-31',
  sunsetScope: 'NEW_ACCOUNTS',
  upcomingChanges: [{
    effectiveOn: '2027-01-01',
    summary: 'Obsidian switches to $100 annual Bilt Cash at the first Bilt anniversary on or after January 1, 2027. Eligible members can make a Legacy Election in the app before that anniversary to keep their hotel credits.',
    sourceUrl: biltOfferTerms,
  }],
  usageTips: biltHotelTips,
} as const;
const biltPalladiumHotel = {
  issuerSourceUrl: biltOfferTerms,
  sunsetAfter: '2026-12-31',
  sunsetScope: 'NEW_ACCOUNTS',
  upcomingChanges: [{
    effectiveOn: '2027-01-01',
    summary: 'Palladium switches to $600 annual Bilt Cash at the first Bilt anniversary on or after January 1, 2027. Eligible members can make a Legacy Election in the app before that anniversary to keep their hotel credits.',
    sourceUrl: biltOfferTerms,
  }],
  usageTips: biltHotelTips,
} as const;
const biltTransitionTips = [
  'New accounts receive Bilt Cash at opening. Earlier accounts switch on their first Bilt anniversary on or after January 1, 2027, unless they made a Legacy Election.',
  'Check the anniversary in Bilt. It uses the first day of the first billing cycle starting after opening. Unused hotel credit expires at the automatic switch.',
] as const;
const autographAirlineCredit = {
  cycleRuleLabel: 'Annual, starting on the first of the month after fee assessment',
  description: '$50 Annual Airline Statement Credit (first $50+ airline purchase, resets the month after fee assessment)',
  usageTips: [
    'Make one purchase of at least $50 coded as an airline or air carrier. Charter and private jet flights are excluded.',
    'Available at opening. The next period starts on the first of the month after the annual fee is assessed, then every 12 months.',
  ],
  openDrift: 'Renewal uses the first day of the month after fee assessment. The wallet uses the opening anniversary until the assessment date is available.',
} as const;

export const predefinedCardsData = [
  {
    ...americanExpressCardCatalog["American Express Gold Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/gold-card/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["American Express Platinum Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/platinum/',
    lastVerifiedAt: '2026-12-29',
  },
  {
    ...americanExpressCardCatalog["American Express Business Platinum Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/american-express-business-platinum-credit-card-amex/',
    lastVerifiedAt: '2026-12-29',
  },
  {
    ...americanExpressCardCatalog["American Express Business Gold Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/american-express-business-gold-card-amex/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["Hilton Honors American Express Aspire Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/hilton-honors-aspire/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["Hilton Honors American Express Surpass Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/hilton-honors-surpass/',
    lastVerifiedAt: '2026-12-29',
  },
  {
    ...americanExpressCardCatalog["Hilton Honors American Express Business Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/hilton-honors/',
    lastVerifiedAt: '2026-12-29',
  },
  {
    ...americanExpressCardCatalog["Delta SkyMiles Gold American Express Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/delta-skymiles-gold-american-express-card/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["Delta SkyMiles Platinum American Express Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/delta-skymiles-platinum-american-express-card/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["Delta SkyMiles Reserve American Express Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/delta-skymiles-reserve-american-express-card/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["Marriott Bonvoy Brilliant American Express Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/marriott-bonvoy-brilliant/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["Marriott Bonvoy Business American Express Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/amex-marriott-bonvoy-business-credit-card/',
    lastVerifiedAt: '2026-12-29',
  },
  {
    ...americanExpressCardCatalog["American Express Green Card"],
    lastVerifiedAt: '2026-12-14',
    closedToNewApplicants: 'Closed to new applications since 2026-07 (renamed American Express Classic Green Card for existing cardholders on 2026-08-20); existing cardholders retain the $150 annual fee and $219 CLEAR+ credit (prior issuerSourceUrl pointed to generic Amex card hub).',
  },
  {
    ...americanExpressCardCatalog["Delta SkyMiles Gold Business American Express Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/en-us/business/credit-cards/delta-skymiles-gold/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["Delta SkyMiles Platinum Business American Express Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/en-us/business/credit-cards/delta-skymiles-platinum/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["Delta SkyMiles Reserve Business American Express Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/en-us/business/credit-cards/delta-skymiles-reserve/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["Marriott Bonvoy Bevy American Express Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/marriott-bonvoy-bevy/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["Blue Cash Preferred Card from American Express"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/blue-cash-preferred/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["Blue Cash Everyday Card from American Express"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/blue-cash-everyday/',
    lastVerifiedAt: '2026-12-29',
  },
  {
    ...americanExpressCardCatalog["American Express Platinum Card for Charles Schwab"],
    issuerSourceUrl: 'https://www.schwab.com/credit-cards/platinum-card',
    lastVerifiedAt: '2026-12-29',
  },
  {
    ...americanExpressCardCatalog["American Express Graphite Business Cash Unlimited Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/graphite-business-cash-unlimited-card/',
    lastVerifiedAt: '2026-12-06',
  },
  {
    ...americanExpressCardCatalog["Hilton Honors American Express Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/hilton-honors/',
    lastVerifiedAt: '2026-12-15',
  },
  {
    ...americanExpressCardCatalog["The Blue Business Plus Credit Card from American Express"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/american-express-blue-business-plus-credit-card-amex/',
    lastVerifiedAt: '2026-12-15',
  },
  {
    ...americanExpressCardCatalog["Delta SkyMiles Blue American Express Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/card/delta-skymiles-blue-american-express-card/',
    lastVerifiedAt: '2026-12-15',
  },
  {
    ...americanExpressCardCatalog["The American Express Blue Business Cash Card"],
    issuerSourceUrl: 'https://www.americanexpress.com/us/credit-cards/business/business-credit-cards/american-express-blue-business-cash-card-amex/',
    lastVerifiedAt: '2026-12-15',
  },

  {
    catalogKey: 'card:csp',
    issuerSourceUrl: 'https://creditcards.chase.com/rewards-credit-cards/sapphire/preferred',
    lastVerifiedAt: '2026-12-29',
    name: 'Chase Sapphire Preferred',
    issuer: 'Chase',
    annualFee: 95,
    imageUrl: '/images/cards/csp.webp',
    benefits: [
      {
        catalogKey: 'benefit:csp:100-annual-hotel-credit-booked-through-chase-travel',
        parentCatalogKey: 'card:csp',
        description: '$100 Annual Hotel Credit (Booked through Chase Travel)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:csp:10-monthly-doordash-credit',
        parentCatalogKey: 'card:csp',
        description: '$10 Monthly DoorDash Non-Restaurant Promo Credit (DashPass required; through 12/31/2029)',
        category: 'Food Delivery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        sunsetAfter: '2029-12-31',
        issuerSourceUrl: 'https://creditcards.chase.com/rewards-credit-cards/sapphire/preferred',
        lastVerifiedAt: '2026-12-14',
      },
      {
        catalogKey: 'benefit:csp:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years',
        parentCatalogKey: 'card:csp',
        description: '$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:csp:complimentary-apple-tv-subscription-through-2026-12-31',
        parentCatalogKey: 'card:csp',
        description: 'Complimentary 1-Year Apple TV Subscription ($180 value; activate by 12/31/2026)',
        usageTips: ['Activate through Chase by December 31, 2026. Your subscription runs at least 12 months from activation.'],
        category: 'Entertainment',
        maxAmount: 180,
        frequency: 'ONE_TIME',
        percentage: 0,
        sunsetAfter: '2026-12-31',
        issuerSourceUrl: 'https://www.chase.com/sapphire-cards/personal/preferred',
        lastVerifiedAt: '2026-12-21',
      },
    ],
  },
  {
    catalogKey: 'card:csr',
    issuerSourceUrl: 'https://creditcards.chase.com/rewards-credit-cards/sapphire/reserve',
    lastVerifiedAt: '2026-12-29',
    name: 'Chase Sapphire Reserve',
    issuer: 'Chase',
    annualFee: 795,
    imageUrl: '/images/cards/csr.webp',
    benefits: [
      {
        catalogKey: 'benefit:csr:300-annual-travel-credit',
        parentCatalogKey: 'card:csr',
        description: '$300 Annual Travel Credit',
        usageTips: sapphireAnnualTravelTips,
        category: 'Travel',
        maxAmount: 300,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:csr:150-semi-annual-fine-dining-credit-select-restaurants-jan-jun',
        parentCatalogKey: 'card:csr',
        description: '$150 Semi-Annual Exclusive Tables Dining Credit (OpenTable — Jan-Jun)',
        category: 'Dining',
        maxAmount: 150,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:csr:150-semi-annual-fine-dining-credit-select-restaurants-jul-dec',
        parentCatalogKey: 'card:csr',
        description: '$150 Semi-Annual Exclusive Tables Dining Credit (OpenTable — Jul-Dec)',
        category: 'Dining',
        maxAmount: 150,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:csr:250-the-edit-credit-up-to-2-prepaid-bookings:calendar-year',
        replacesCatalogKey: 'benefit:csr:250-the-edit-credit-up-to-2-prepaid-bookings-annually',
        issuerSourceUrl: 'https://www.chase.com/travel/guide/hotels/the-edit-chase-travel-credits-benefits',
        lastVerifiedAt: '2026-12-06',
        parentCatalogKey: 'card:csr',
        description: '$250 The Edit Credit (up to 2 prepaid 2+ night bookings per calendar year; $500 total)',
        category: 'Travel',
        maxAmount: 250,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
        occurrencesInCycle: 2,
      },
      {
        catalogKey: 'benefit:csr:250-select-chase-travel-hotel-credit-through-12-31-2026',
        sunsetAfter: '2026-12-31',
        parentCatalogKey: 'card:csr',
        issuerSourceUrl: 'https://www.chase.com/personal/credit-cards/offerdetails/chasesapphire',
        lastVerifiedAt: '2026-12-21',
        description: '$250 Select Chase Travel Hotel Credit (IHG/Montage/Pendry/Omni/Virgin/Minor/Pan Pacific, 2+ nights prepaid; through 12/31/2026)',
        usageTips: sapphireSelectHotelTips,
        category: 'Travel',
        maxAmount: 250,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:csr:150-semi-annual-stubhub-credit-event-tickets-jan-jun',
        parentCatalogKey: 'card:csr',
        description: '$150 Semi-Annual StubHub / viagogo Credit (Jan-Jun; activation required; through 12/31/2027)',
        category: 'Entertainment',
        maxAmount: 150,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:csr:150-semi-annual-stubhub-credit-event-tickets-jul-dec',
        parentCatalogKey: 'card:csr',
        description: '$150 Semi-Annual StubHub / viagogo Credit (Jul-Dec; activation required; through 12/31/2027)',
        category: 'Entertainment',
        maxAmount: 150,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:csr:25-monthly-doordash-promo-credits',
        effectiveFrom: '2026-10-01',
        sunsetAfter: '2029-12-31',
        issuerSourceUrl: 'https://help.doordash.com/en-us/consumers/article/chase-partnership',
        lastVerifiedAt: '2026-12-06',
        parentCatalogKey: 'card:csr',
        description: '$35 Monthly DoorDash Promos ($15 restaurant/general + two $10 non-restaurant; DashPass required; through 12/31/2029)',
        category: 'Food Delivery',
        maxAmount: 35,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:csr:10-monthly-lyft-credit',
        parentCatalogKey: 'card:csr',
        description: '$10 Monthly Lyft Credit (through 9/30/2027)',
        category: 'Transportation',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        sunsetAfter: '2027-09-30',
      },
      {
        catalogKey: 'benefit:csr:20-83-monthly-apple-subscriptions-tv-and-music',
        parentCatalogKey: 'card:csr',
        description: '$27 Monthly Apple Subscriptions (Apple TV & Apple Music; $324/yr value; activate by 6/22/2027)',
        category: 'Entertainment',
        maxAmount: 27,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        sunsetAfter: '2027-06-22',
      },
      {
        catalogKey: 'benefit:csr:10-monthly-peloton-credit',
        parentCatalogKey: 'card:csr',
        description: '$10 Monthly Peloton Membership Credit (activation required; through 12/31/2027)',
        category: 'Fitness',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:csr:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years',
        parentCatalogKey: 'card:csr',
        description: '$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:csr:points-boost-up-to-2c-per-point-on-select-chase-travel-bookings',
        parentCatalogKey: 'card:csr',
        description: 'Points Boost: Up to 2¢ per point on select Chase Travel bookings',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
      },
    ],
  },
  {
    catalogKey: 'card:sapphire-reserve-business',
    issuerSourceUrl: 'https://creditcards.chase.com/business-credit-cards/sapphire/reserve',
    lastVerifiedAt: '2026-12-29',
    name: 'Sapphire Reserve for Business',
    issuer: 'Chase',
    annualFee: 795,
    imageUrl: '/images/cards/sapphire-reserve-business.webp',
    benefits: [
      {
        catalogKey: 'benefit:sapphire-reserve-business:300-annual-travel-credit',
        parentCatalogKey: 'card:sapphire-reserve-business',
        description: '$300 Annual Travel Credit',
        usageTips: sapphireAnnualTravelTips,
        category: 'Travel',
        maxAmount: 300,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        openDrift: 'The December 31 cutoff needs a current Business Select hotel disclosure. The Edit is a separate credit.',
        catalogKey: 'benefit:sapphire-reserve-business:250-select-chase-travel-hotel-credit-through-2026-12-31',
        sunsetAfter: '2026-12-31',
        parentCatalogKey: 'card:sapphire-reserve-business',
        description: '$250 Select Chase Travel Hotel Credit (prepaid 2+ nights; through 12/31/2026)',
        usageTips: sapphireSelectHotelTips,
        category: 'Travel',
        maxAmount: 250,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:sapphire-reserve-business:500-the-edit-credit',
        upcomingChanges: [
          {
            effectiveOn: '2027-01-01',
            summary: 'The Edit annual credit doubles from $500 (2x $250) to $1,000 (4x $250 per prepaid 2+ night booking).',
            maxAmount: 1000,
            sourceUrl: 'https://creditcards.chase.com/business-credit-cards/sapphire/reserve',
            description: '$1,000 Annual The Edit Credit (4x $250 per prepaid 2+ night booking)',
          },
        ],
        parentCatalogKey: 'card:sapphire-reserve-business',
        description: '$500 Annual The Edit Credit (prepaid 2+ nights; up to $250 per transaction; rises to $1,000 [4x $250] on 1/1/2027)',
        category: 'Travel',
        maxAmount: 500,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:sapphire-reserve-business:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years',
        parentCatalogKey: 'card:sapphire-reserve-business',
        description: '$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:sapphire-reserve-business:200-annual-google-workspace-credit',
        sunsetAfter: '2027-12-31',
        parentCatalogKey: 'card:sapphire-reserve-business',
        description: '$200 Annual Google Workspace Credit (direct purchases; through 12/31/2027)',
        category: 'Business Services',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:sapphire-reserve-business:200-ziprecruiter-credit-jan-jun',
        sunsetAfter: '2027-12-31',
        parentCatalogKey: 'card:sapphire-reserve-business',
        description: '$200 ZipRecruiter Credit (Jan-Jun; through 12/31/2027)',
        category: 'Business Services',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:sapphire-reserve-business:200-ziprecruiter-credit-jul-dec',
        sunsetAfter: '2027-12-31',
        parentCatalogKey: 'card:sapphire-reserve-business',
        description: '$200 ZipRecruiter Credit (Jul-Dec; through 12/31/2027)',
        category: 'Business Services',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:sapphire-reserve-business:10-monthly-lyft-credit',
        sunsetAfter: '2027-09-30',
        parentCatalogKey: 'card:sapphire-reserve-business',
        description: '$10 Monthly Lyft Credit (through 9/30/2027)',
        category: 'Transportation',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:sapphire-reserve-business:25-monthly-doordash-promos',
        sunsetAfter: '2027-12-31',
        parentCatalogKey: 'card:sapphire-reserve-business',
        description: '$25 Monthly DoorDash Promos ($5 restaurant + two $10 non-restaurant; DashPass required; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 25,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:sapphire-reserve-business:50-curated-gift-card-credit-jan-jun',
        sunsetAfter: '2028-10-31',
        parentCatalogKey: 'card:sapphire-reserve-business',
        description: '$50 Curated Gift Card Credit (direct purchases at giftcards.com/reservebusiness; Jan-Jun; through 10/31/2028)',
        category: 'Shopping',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:sapphire-reserve-business:50-curated-gift-card-credit-jul-dec',
        sunsetAfter: '2028-10-31',
        parentCatalogKey: 'card:sapphire-reserve-business',
        description: '$50 Curated Gift Card Credit (direct purchases at giftcards.com/reservebusiness; Jul-Dec; through 10/31/2028)',
        category: 'Shopping',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
    ],
  },
  {
    catalogKey: 'card:ink-business-preferred',
    issuerSourceUrl: 'https://creditcards.chase.com/business-credit-cards/ink/business-preferred',
    lastVerifiedAt: '2026-12-09',
    name: 'Chase Ink Business Preferred',
    issuer: 'Chase',
    annualFee: 95,
    imageUrl: '/images/cards/ink-business-preferred.webp',
    benefits: [
      {
        catalogKey: 'benefit:ink-business-preferred:10-monthly-doordash-non-restaurant-promo',
        parentCatalogKey: 'card:ink-business-preferred',
        description: '$10 Monthly DoorDash Non-Restaurant Promo Credit (DashPass required; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        sunsetAfter: '2027-12-31',
      },
    ],
  },
  {
    catalogKey: 'card:ihg-premier',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier',
    lastVerifiedAt: '2026-12-29',
    effectiveFrom: '2026-10-01',
    name: 'IHG One Rewards Premier Credit Card',
    issuer: 'Chase',
    annualFee: 150,
    imageUrl: '/images/cards/ihg-premier.webp',
    benefits: [
      {
        catalogKey: 'benefit:ihg-premier:annual-anniversary-free-night-up-to-40k-points',
        parentCatalogKey: 'card:ihg-premier',
        description: 'Annual Anniversary Free Night (up to 40k points in 2026; rises to 50k points starting 2027, with top-off)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        upcomingChanges: [
          {
            effectiveOn: '2027-01-01',
            summary: 'Anniversary Free Night redemption cap rises from 40,000 points to 50,000 points (points top-off retained).',
            sourceUrl: 'https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier',
            description: 'Annual Anniversary Free Night (up to 50k points, with points top-off)',
          },
        ],
      },
      {
        catalogKey: 'benefit:ihg-premier:25-quarterly-ihg-food-and-beverage-rewards',
        parentCatalogKey: 'card:ihg-premier',
        description: '$25 Quarterly IHG Food & Beverage Rewards Voucher ($100/yr at IHG hotels)',
        category: 'Dining',
        maxAmount: 25,
        frequency: 'QUARTERLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 3,
        effectiveFrom: '2026-10-01',
      },
      {
        catalogKey: 'benefit:ihg-premier:100-annual-airline-statement-credit',
        parentCatalogKey: 'card:ihg-premier',
        description: '$100 Annual Airline Statement Credit ($250+ direct airline flight purchase; through 12/31/2027)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
        effectiveFrom: '2026-10-01',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:ihg-premier:25-united-travelbank-cash-jan-jun',
        parentCatalogKey: 'card:ihg-premier',
        description: '$25 Semi-Annual United TravelBank Cash (Jan-Jun; MileagePlus registration required)',
        category: 'Travel',
        maxAmount: 25,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:ihg-premier:25-united-travelbank-cash-jul-dec',
        parentCatalogKey: 'card:ihg-premier',
        description: '$25 Semi-Annual United TravelBank Cash (Jul-Dec; MileagePlus registration required)',
        category: 'Travel',
        maxAmount: 25,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:ihg-premier:10-monthly-instacart-credit',
        parentCatalogKey: 'card:ihg-premier',
        description: '$10 Monthly Instacart Credit ($120/yr; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        effectiveFrom: '2026-10-01',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:ihg-premier:10-monthly-doordash-non-restaurant-promo',
        parentCatalogKey: 'card:ihg-premier',
        description: '$10 Monthly DoorDash Non-Restaurant Promo ($120/yr; DashPass required; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        effectiveFrom: '2026-10-01',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:ihg-premier:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years',
        parentCatalogKey: 'card:ihg-premier',
        description: '$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:ihg-premier-business',
    issuerSourceUrl: 'https://creditcards.chase.com/business-credit-cards/ihg/business',
    lastVerifiedAt: '2026-12-29',
    effectiveFrom: '2026-10-01',
    name: 'IHG One Rewards Business Credit Card',
    issuer: 'Chase',
    annualFee: 200,
    imageUrl: '/images/cards/ihg-premier-business.webp',
    benefits: [
      {
        catalogKey: 'benefit:ihg-premier-business:annual-anniversary-free-night-up-to-40k-points',
        parentCatalogKey: 'card:ihg-premier-business',
        description: 'Annual Anniversary Free Night (up to 40k points in 2026; rises to 50k points starting 2027, with top-off)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        upcomingChanges: [
          {
            effectiveOn: '2027-01-01',
            summary: 'Anniversary Free Night redemption cap rises from 40,000 points to 50,000 points (points top-off retained).',
            sourceUrl: 'https://creditcards.chase.com/business-credit-cards/ihg/business',
            description: 'Annual Anniversary Free Night (up to 50k points, with points top-off)',
          },
        ],
      },
      {
        catalogKey: 'benefit:ihg-premier-business:25-quarterly-ihg-food-and-beverage-rewards',
        parentCatalogKey: 'card:ihg-premier-business',
        description: '$25 Quarterly IHG Food & Beverage Rewards Voucher ($100/yr at IHG hotels)',
        category: 'Dining',
        maxAmount: 25,
        frequency: 'QUARTERLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 3,
        effectiveFrom: '2026-10-01',
      },
      {
        catalogKey: 'benefit:ihg-premier-business:100-annual-airline-statement-credit',
        parentCatalogKey: 'card:ihg-premier-business',
        description: '$100 Annual Airline Statement Credit ($250+ direct airline flight purchase; through 12/31/2027)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
        effectiveFrom: '2026-10-01',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:ihg-premier-business:100-annual-expensify-statement-credit',
        parentCatalogKey: 'card:ihg-premier-business',
        description: '$100 Annual Expensify Statement Credit',
        category: 'Business Services',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
        effectiveFrom: '2026-10-01',
      },
      {
        catalogKey: 'benefit:ihg-premier-business:10-monthly-instacart-credit',
        parentCatalogKey: 'card:ihg-premier-business',
        description: '$10 Monthly Instacart Credit ($120/yr; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        effectiveFrom: '2026-10-01',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:ihg-premier-business:10-monthly-doordash-non-restaurant-promo',
        parentCatalogKey: 'card:ihg-premier-business',
        description: '$10 Monthly DoorDash Non-Restaurant Promo ($120/yr; DashPass required; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        effectiveFrom: '2026-10-01',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:ihg-premier-business:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years',
        parentCatalogKey: 'card:ihg-premier-business',
        description: '$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:united-explorer',
    issuerSourceUrl: 'https://www.chase.com/personal/credit-cards/united/united-explorer-card',
    lastVerifiedAt: '2026-12-06',
    name: 'Chase United Explorer Card',
    issuer: 'Chase',
    annualFee: 150,
    imageUrl: '/images/cards/united-explorer.webp',
    benefits: [
      {
        catalogKey: 'benefit:united-explorer:2-united-club-one-time-passes',
        parentCatalogKey: 'card:united-explorer',
        description: '2 United Club One-Time Passes (Anniversary Year)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-explorer:50-united-hotels-credit',
        parentCatalogKey: 'card:united-explorer',
        description: '$50 United Hotels Credit (2x per anniversary year; $100 total)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        occurrencesInCycle: 2,
      },
      {
        catalogKey: 'benefit:united-explorer:5-monthly-rideshare-credit',
        parentCatalogKey: 'card:united-explorer',
        description: '$5 Monthly Rideshare Credit ($60/yr; annual enrollment required)',
        category: 'Transportation',
        maxAmount: 5,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:united-explorer:50-avis-budget-car-rental-credit',
        parentCatalogKey: 'card:united-explorer',
        description: '$50 Avis/Budget TravelBank Credit (2x $25 on 1st & 2nd rentals via cars.united.com)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-explorer:100-jsx-credit',
        parentCatalogKey: 'card:united-explorer',
        description: '$100 Annual JSX Flight Credit (anniversary year)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-explorer:10-monthly-instacart-credit',
        parentCatalogKey: 'card:united-explorer',
        description: '$10 Monthly Instacart Credit ($120/yr; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:united-explorer:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years',
        parentCatalogKey: 'card:united-explorer',
        description: '$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:united-explorer:100-united-travelbank-after-10k-spend',
        parentCatalogKey: 'card:united-explorer',
        description: '$100 United TravelBank Cash (after $10,000 calendar-year spend)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:united-quest',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/united/united-quest',
    lastVerifiedAt: '2026-12-09',
    name: 'Chase United Quest Card',
    issuer: 'Chase',
    annualFee: 350,
    imageUrl: '/images/cards/united-quest.webp',
    benefits: [
      {
        catalogKey: 'benefit:united-quest:125-annual-united-purchase-credit',
        parentCatalogKey: 'card:united-quest',
        description: '$200 Annual United TravelBank Cash (Cardmember Anniversary)',
        category: 'Travel',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-quest:5-000-mile-anniversary-award-flight-credit',
        parentCatalogKey: 'card:united-quest',
        description: '10,000-Mile Anniversary Award Flight Discount (plus 2nd 10k discount at $20k calendar spend)',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-quest:150-renowned-hotels-credit',
        parentCatalogKey: 'card:united-quest',
        description: '$150 Renowned Hotels & Resorts Credit (prepaid stays; anniversary year)',
        category: 'Travel',
        maxAmount: 150,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-quest:8-monthly-rideshare-credit',
        parentCatalogKey: 'card:united-quest',
        description: '$8 Monthly Rideshare Credit ($12 in Dec; $100/yr total; annual enrollment required)',
        category: 'Transportation',
        maxAmount: 8,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:united-quest:50-avis-budget-car-rental-credit',
        parentCatalogKey: 'card:united-quest',
        description: '$80 Avis/Budget TravelBank Credit (2x $40 on 1st & 2nd rentals via cars.united.com)',
        category: 'Travel',
        maxAmount: 80,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-quest:100-jsx-credit',
        parentCatalogKey: 'card:united-quest',
        description: '$150 Annual JSX Flight Credit (anniversary year)',
        category: 'Travel',
        maxAmount: 150,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-quest:15-monthly-instacart-credit',
        parentCatalogKey: 'card:united-quest',
        description: '$15 Monthly Instacart Credit ($10 + $5/mo; $180/yr; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 15,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:united-quest:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years',
        parentCatalogKey: 'card:united-quest',
        description: '$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:united-business',
    issuerSourceUrl: 'https://www.chase.com/business/credit-cards/united-business-cards/united-business-card',
    lastVerifiedAt: '2026-12-06',
    name: 'Chase United Business Card',
    issuer: 'Chase',
    annualFee: 150,
    imageUrl: '/images/cards/united-business.webp',
    benefits: [
      {
        catalogKey: 'benefit:united-business:2-united-club-one-time-passes',
        parentCatalogKey: 'card:united-business',
        description: '2 United Club One-Time Passes (Anniversary Year)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-business:125-united-travelbank-credit:calendar-year',
        replacesCatalogKey: 'benefit:united-business:100-united-travel-credit',
        parentCatalogKey: 'card:united-business',
        description: '$125 United TravelBank Credit (after 5 United flight purchases of $100+ per calendar year)',
        category: 'Travel',
        maxAmount: 125,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:united-business:50-united-hotels-credit',
        parentCatalogKey: 'card:united-business',
        description: '$50 United Hotels Credit (2x per anniversary year; $100 total)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        occurrencesInCycle: 2,
      },
      {
        catalogKey: 'benefit:united-business:5-monthly-rideshare-credit',
        parentCatalogKey: 'card:united-business',
        description: '$8 Monthly Rideshare Credit ($12 in Dec; $100/yr total; annual enrollment required)',
        category: 'Transportation',
        maxAmount: 8,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:united-business:50-avis-budget-car-rental-credit',
        parentCatalogKey: 'card:united-business',
        description: '$50 Avis/Budget TravelBank Credit (2x $25 on 1st & 2nd rentals via cars.united.com)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-business:100-jsx-credit',
        parentCatalogKey: 'card:united-business',
        description: '$100 Annual JSX Flight Credit (anniversary year)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-business:10-monthly-instacart-credit',
        parentCatalogKey: 'card:united-business',
        description: '$10 Monthly Instacart Credit ($120/yr; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:united-business:25-farelock-credit',
        parentCatalogKey: 'card:united-business',
        description: '$25 Annual United FareLock Credit (anniversary year)',
        category: 'Travel',
        maxAmount: 25,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-business:5000-mile-better-together-anniversary-bonus',
        parentCatalogKey: 'card:united-business',
        description: "5,000-Mile 'Better Together' Anniversary Bonus (with personal Chase United card)",
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:southwest-plus',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/southwest/plus',
    lastVerifiedAt: '2026-12-06',
    name: 'Chase Southwest Rapid Rewards Plus Card',
    issuer: 'Chase',
    annualFee: 99,
    imageUrl: '/images/cards/southwest-plus.webp',
    benefits: [
      {
        catalogKey: 'benefit:southwest-plus:3-000-anniversary-bonus-points',
        parentCatalogKey: 'card:southwest-plus',
        description: '3,000 Anniversary Bonus Points',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:southwest-plus:10-percent-annual-flight-discount-promo-code',
        parentCatalogKey: 'card:southwest-plus',
        description: '10% Annual Southwest Flight Discount Promo Code (excludes Basic fares)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 10,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:southwest-plus:10000-companion-pass-qualifying-points',
        parentCatalogKey: 'card:southwest-plus',
        description: '10,000 Companion Pass Qualifying Points Boost',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:southwest-premier',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/southwest/premier',
    lastVerifiedAt: '2026-12-06',
    name: 'Southwest Rapid Rewards Premier Credit Card',
    issuer: 'Chase',
    annualFee: 149,
    imageUrl: '/images/cards/southwest-premier.webp',
    benefits: [
      {
        catalogKey: 'benefit:southwest-premier:6-000-anniversary-points',
        parentCatalogKey: 'card:southwest-premier',
        description: '6,000 Anniversary Bonus Points',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:southwest-premier:15-percent-annual-flight-discount-promo-code',
        parentCatalogKey: 'card:southwest-premier',
        description: '15% Annual Southwest Flight Discount Promo Code (excludes Basic fares)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 15,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:southwest-premier:10000-companion-pass-qualifying-points',
        parentCatalogKey: 'card:southwest-premier',
        description: '10,000 Companion Pass Qualifying Points Boost',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:southwest-priority',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/southwest/priority',
    lastVerifiedAt: '2026-12-06',
    name: 'Southwest Rapid Rewards Priority Credit Card',
    issuer: 'Chase',
    annualFee: 229,
    imageUrl: '/images/cards/southwest-priority.webp',
    benefits: [
      {
        catalogKey: 'benefit:southwest-priority:7500-anniversary-points',
        parentCatalogKey: 'card:southwest-priority',
        description: '7,500 Anniversary Bonus Points',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:southwest-priority:10000-companion-pass-qualifying-points',
        parentCatalogKey: 'card:southwest-priority',
        description: '10,000 Companion Pass Qualifying Points Boost',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:southwest-performance-business',
    issuerSourceUrl: 'https://creditcards.chase.com/business-credit-cards/southwest/performance-business',
    lastVerifiedAt: '2026-12-06',
    name: 'Southwest Rapid Rewards Performance Business Card',
    issuer: 'Chase',
    annualFee: 299,
    imageUrl: '/images/cards/southwest-performance-business.webp',
    benefits: [
      {
        catalogKey: 'benefit:southwest-performance-business:9000-anniversary-points',
        parentCatalogKey: 'card:southwest-performance-business',
        description: '9,000 Anniversary Bonus Points',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:southwest-performance-business:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years',
        parentCatalogKey: 'card:southwest-performance-business',
        description: '$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:southwest-performance-business:10000-companion-pass-qualifying-points',
        parentCatalogKey: 'card:southwest-performance-business',
        description: '10,000 Companion Pass Qualifying Points Boost',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:marriott-boundless',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/boundless',
    lastVerifiedAt: '2026-12-29',
    name: 'Marriott Bonvoy Boundless Credit Card',
    issuer: 'Chase',
    annualFee: 95,
    imageUrl: '/images/cards/marriott-boundless.webp',
    benefits: [
      {
        catalogKey: 'benefit:marriott-boundless:annual-free-night-award-up-to-35k-points',
        parentCatalogKey: 'card:marriott-boundless',
        description: 'Annual Free Night Award (up to 35k points; top-off up to 25k points)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:marriott-boundless:50-semi-annual-airline-credit-jan-jun',
        parentCatalogKey: 'card:marriott-boundless',
        description: '$50 Semi-Annual Airline Statement Credit ($250+ direct airline spend, Jan-Jun, through 6/30/2027)',
        lastVerifiedAt: '2026-12-21',
        usageTips: ['For eligible existing cardholders as of January 7, 2026, one-time activation is required.'],
        upcomingChanges: [{
          effectiveOn: '2027-01-01',
          sourceUrl: 'https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/boundless',
          summary: 'Only new cardmembers who applied June 4–December 31, 2026 qualify for the final airline credit.',
          description: '$50 Airline Statement Credit ($250+ direct airline spend, June 4–December 31, 2026 applicants only, through 6/30/2027)',
          usageTips: ['Registration is automatic at card activation for June 4–December 31, 2026 applicants. Spend $250 directly with airlines in January–June 2027.'],
        }],
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
        sunsetAfter: '2027-06-30',
      },
      {
        catalogKey: 'benefit:marriott-boundless:50-semi-annual-airline-credit-jul-dec',
        parentCatalogKey: 'card:marriott-boundless',
        description: '$50 Airline Statement Credit ($250+ direct airline spend, eligible accounts through 12/31/2026)',
        lastVerifiedAt: '2026-12-21',
        usageTips: [
          'Cardmembers by January 7, 2026 must activate once and spend $250 directly with airlines in July–December.',
          'June 4–December 31, 2026 applicants enroll at activation. Their first $250 spend window starts June 4 and ends December 31.',
        ],
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
        sunsetAfter: '2026-12-31',
      },
    ],
  },
  {
    catalogKey: 'card:ritz-carlton',
    openDrift: 'The current $450 annual fee needs confirmation from cardholder pricing.',
    issuerSourceUrl: 'https://marriott.chase.com/ritz-carlton/benefits',
    lastVerifiedAt: '2026-12-29',
    closedToNewApplicants: 'Closed to new direct applications since 2018-07 (available via product change from eligible Chase Marriott cards after 12 months); official benefits page intentionally omits the $450 annual fee.',
    name: 'The Ritz-Carlton Credit Card',
    issuer: 'Chase',
    annualFee: 450,
    imageUrl: '/images/cards/ritz-carlton.webp',
    benefits: [
      {
        catalogKey: 'benefit:ritz-carlton:300-annual-travel-credit:calendar-year',
        replacesCatalogKey: 'benefit:ritz-carlton:300-annual-travel-credit',
        parentCatalogKey: 'card:ritz-carlton',
        description: '$300 Annual Airline Incidental Travel Credit (calendar year; call/message Chase to apply)',
        category: 'Travel',
        maxAmount: 300,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:ritz-carlton:annual-free-night-award-up-to-85-000-points',
        parentCatalogKey: 'card:ritz-carlton',
        description: 'Annual Free Night Award (up to 85,000 points; top-off up to 25k points)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:ritz-carlton:3-club-level-upgrade-certificates',
        parentCatalogKey: 'card:ritz-carlton',
        description: '3 Annual Ritz-Carlton Club Level Upgrade Certificates (paid stays up to 7 nights)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        occurrencesInCycle: 3,
      },
      {
        catalogKey: 'benefit:ritz-carlton:100-hotel-credit-the-ritz-carlton-and-st-regis-hotels',
        parentCatalogKey: 'card:ritz-carlton',
        description: '$100 Hotel Credit per 2+ Night Paid Stay (The Ritz-Carlton & St. Regis)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
      },
      {
        catalogKey: 'benefit:ritz-carlton:priority-pass-select-membership',
        parentCatalogKey: 'card:ritz-carlton',
        description: 'Priority Pass Select Membership & Chase Sapphire Lounge Access',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
      },
      {
        catalogKey: 'benefit:ritz-carlton:global-entry-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:ritz-carlton',
        description: '$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:freedom-flex',
    issuerSourceUrl: 'https://www.chase.com/personal/credit-cards/freedom/flex',
    lastVerifiedAt: '2026-12-15',
    name: 'Chase Freedom Flex',
    issuer: 'Chase',
    annualFee: 0,
    imageUrl: '/images/cards/freedom-flex.webp',
    benefits: [
      {
        catalogKey: 'benefit:freedom-flex:activate-5-quarterly-categories-up-to-1-500-spend',
        parentCatalogKey: 'card:freedom-flex',
        description: 'Activate 5% Quarterly Categories (up to $1,500 spend)',
        category: 'Rewards',
        maxAmount: 75,
        frequency: 'QUARTERLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 3,
      },
    ],
  },
  {
    catalogKey: 'card:world-of-hyatt',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/world-of-hyatt-credit-card',
    lastVerifiedAt: '2026-12-09',
    name: 'World of Hyatt Credit Card',
    issuer: 'Chase',
    annualFee: 95,
    imageUrl: '/images/cards/world-of-hyatt.webp',
    benefits: [
      {
        catalogKey: 'benefit:world-of-hyatt:anniversary-category-1-4-free-night-award',
        parentCatalogKey: 'card:world-of-hyatt',
        description: 'Annual Category 1-4 Free Night Award (Cardmember Anniversary)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:world-of-hyatt:second-category-1-4-free-night-after-15k-spend',
        parentCatalogKey: 'card:world-of-hyatt',
        description: 'Extra Category 1-4 Free Night Award (after $15,000 calendar-year spend)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:world-of-hyatt-business',
    issuerSourceUrl: 'https://creditcards.chase.com/business-credit-cards/world-of-hyatt/hyatt-business-card',
    lastVerifiedAt: '2026-12-09',
    name: 'World of Hyatt Business Credit Card',
    issuer: 'Chase',
    annualFee: 199,
    imageUrl: '/images/cards/world-of-hyatt-business.webp',
    benefits: [
      {
        catalogKey: 'benefit:world-of-hyatt-business:50-hyatt-statement-credit',
        parentCatalogKey: 'card:world-of-hyatt-business',
        description: '$50 Hyatt Statement Credit (2x per anniversary year on $50+ Hyatt spend; $100 total)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        occurrencesInCycle: 2,
      },
    ],
  },
  {
    catalogKey: 'card:united-club',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/united/club-infinite',
    lastVerifiedAt: '2026-12-09',
    name: 'United Club Card',
    issuer: 'Chase',
    annualFee: 695,
    imageUrl: '/images/cards/united-club.webp',
    benefits: [
      {
        catalogKey: 'benefit:united-club:united-club-membership',
        parentCatalogKey: 'card:united-club',
        description: 'United Club Membership (Primary Cardholder + Guest)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-club:200-renowned-hotels-credit',
        parentCatalogKey: 'card:united-club',
        description: '$200 Annual Renowned Hotels & Resorts Credit (prepaid stays; anniversary year)',
        category: 'Travel',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-club:12-monthly-rideshare-credit',
        parentCatalogKey: 'card:united-club',
        description: '$12 Monthly Rideshare Credit ($18 in Dec; $150/yr total; annual enrollment required)',
        category: 'Transportation',
        maxAmount: 12,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:united-club:20-monthly-instacart-credit',
        parentCatalogKey: 'card:united-club',
        description: '$20 Monthly Instacart Credit (two $10 credits/mo; $240/yr; Instacart+ included; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 20,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:united-club:200-jsx-credit',
        parentCatalogKey: 'card:united-club',
        description: '$200 Annual JSX Flight Credit (anniversary year)',
        category: 'Travel',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-club:100-avis-budget-travelbank-credit',
        parentCatalogKey: 'card:united-club',
        description: '$100 Avis/Budget TravelBank Credit (2x $50 on 1st & 2nd rentals via cars.united.com)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-club:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years',
        parentCatalogKey: 'card:united-club',
        description: '$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:united-club-business',
    issuerSourceUrl: 'https://creditcards.chase.com/business-credit-cards/united/united-club-business',
    lastVerifiedAt: '2026-12-09',
    name: 'United Club Business Card',
    issuer: 'Chase',
    annualFee: 695,
    imageUrl: '/images/cards/united-club-business.webp',
    benefits: [
      {
        catalogKey: 'benefit:united-club-business:united-club-membership',
        parentCatalogKey: 'card:united-club-business',
        description: 'United Club Membership (Primary Cardholder + Guest)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-club-business:200-renowned-hotels-credit',
        parentCatalogKey: 'card:united-club-business',
        description: '$200 Annual Renowned Hotels & Resorts Credit (prepaid stays; anniversary year)',
        category: 'Travel',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-club-business:12-monthly-rideshare-credit',
        parentCatalogKey: 'card:united-club-business',
        description: '$12 Monthly Rideshare Credit ($18 in Dec; $150/yr total; annual enrollment required)',
        category: 'Transportation',
        maxAmount: 12,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:united-club-business:20-monthly-instacart-credit',
        parentCatalogKey: 'card:united-club-business',
        description: '$20 Monthly Instacart Credit (two $10 credits/mo; $240/yr; Instacart+ included; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 20,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:united-club-business:200-jsx-credit',
        parentCatalogKey: 'card:united-club-business',
        description: '$200 Annual JSX Flight Credit (anniversary year)',
        category: 'Travel',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-club-business:100-avis-budget-travelbank-credit',
        parentCatalogKey: 'card:united-club-business',
        description: '$100 Avis/Budget TravelBank Credit (2x $50 on 1st & 2nd rentals via cars.united.com)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-club-business:50-farelock-credit',
        parentCatalogKey: 'card:united-club-business',
        description: '$50 Annual United FareLock Credit (anniversary year)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:united-club-business:5000-mile-better-together-anniversary-bonus',
        parentCatalogKey: 'card:united-club-business',
        description: "5,000-Mile 'Better Together' Anniversary Bonus (with personal Chase United card)",
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:aeroplan',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/aircanada/aeroplan',
    lastVerifiedAt: '2026-12-06',
    name: 'Air Canada Aeroplan Card',
    issuer: 'Chase',
    annualFee: 195,
    imageUrl: '/images/cards/aeroplan.webp',
    benefits: [
      {
        catalogKey: 'benefit:aeroplan:50-semi-annual-air-canada-credit-jan-jun',
        parentCatalogKey: 'card:aeroplan',
        description: '$50 Semi-Annual Air Canada Statement Credit (direct Air Canada purchases; Jan-Jun)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:aeroplan:50-semi-annual-air-canada-credit-jul-dec',
        parentCatalogKey: 'card:aeroplan',
        description: '$50 Semi-Annual Air Canada Statement Credit (direct Air Canada purchases; Jul-Dec)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:aeroplan:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years',
        parentCatalogKey: 'card:aeroplan',
        description: '$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:aeroplan:automatic-aeroplan-25k-status-and-5-eupgrades',
        parentCatalogKey: 'card:aeroplan',
        description: 'Automatic Aeroplan 25K Status + 5 Annual eUpgrade Credits',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:southwest-premier-business',
    issuerSourceUrl: 'https://creditcards.chase.com/business-credit-cards/southwest/premier-business',
    lastVerifiedAt: '2026-12-06',
    name: 'Southwest Rapid Rewards Premier Business Credit Card',
    issuer: 'Chase',
    annualFee: 149,
    imageUrl: '/images/cards/southwest-premier-business.webp',
    benefits: [
      {
        catalogKey: 'benefit:southwest-premier-business:6000-anniversary-points',
        parentCatalogKey: 'card:southwest-premier-business',
        description: '6,000 Anniversary Bonus Points',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:southwest-premier-business:15-percent-annual-flight-discount-promo-code',
        parentCatalogKey: 'card:southwest-premier-business',
        description: '15% Annual Southwest Flight Discount Promo Code (excludes Basic fares)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 15,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:southwest-premier-business:10000-companion-pass-qualifying-points',
        parentCatalogKey: 'card:southwest-premier-business',
        description: '10,000 Companion Pass Qualifying Points Boost',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:ihg-premier-select',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/premier-select',
    lastVerifiedAt: '2026-12-09',
    effectiveFrom: '2026-10-01',
    name: 'IHG One Rewards Premier Select Credit Card',
    issuer: 'Chase',
    annualFee: 350,
    imageUrl: '/images/cards/ihg-premier-select.webp',
    benefits: [
      {
        catalogKey: 'benefit:ihg-premier-select:anniversary-free-night-up-to-60k-points',
        parentCatalogKey: 'card:ihg-premier-select',
        description: 'Annual Anniversary Free Night (up to 60,000 points, with top-off)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:ihg-premier-select:75-quarterly-ihg-food-and-beverage-rewards',
        parentCatalogKey: 'card:ihg-premier-select',
        description: '$75 Quarterly IHG Food & Beverage Rewards Voucher ($300/yr at IHG hotels)',
        category: 'Dining',
        maxAmount: 75,
        frequency: 'QUARTERLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 3,
      },
      {
        catalogKey: 'benefit:ihg-premier-select:200-annual-airline-statement-credit',
        parentCatalogKey: 'card:ihg-premier-select',
        description: '$200 Annual Airline Statement Credit ($250+ direct airline flight purchase; through 12/31/2027)',
        category: 'Travel',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:ihg-premier-select:25-united-travelbank-cash-jan-jun',
        parentCatalogKey: 'card:ihg-premier-select',
        description: '$25 Semi-Annual United TravelBank Cash (Jan-Jun; MileagePlus registration required)',
        category: 'Travel',
        maxAmount: 25,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:ihg-premier-select:25-united-travelbank-cash-jul-dec',
        parentCatalogKey: 'card:ihg-premier-select',
        description: '$25 Semi-Annual United TravelBank Cash (Jul-Dec; MileagePlus registration required)',
        category: 'Travel',
        maxAmount: 25,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:ihg-premier-select:10-monthly-instacart-credit',
        parentCatalogKey: 'card:ihg-premier-select',
        description: '$10 Monthly Instacart Credit ($120/yr; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:ihg-premier-select:10-monthly-doordash-non-restaurant-promo',
        parentCatalogKey: 'card:ihg-premier-select',
        description: '$10 Monthly DoorDash Non-Restaurant Promo ($120/yr; DashPass required; through 12/31/2027)',
        category: 'Food Delivery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        sunsetAfter: '2027-12-31',
      },
      {
        catalogKey: 'benefit:ihg-premier-select:120-global-entry-tsa-precheck-or-nexus-credit-every-4-years',
        parentCatalogKey: 'card:ihg-premier-select',
        description: '$120 Global Entry, TSA PreCheck, or NEXUS Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:british-airways',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/avios/british-airways',
    lastVerifiedAt: '2026-12-06',
    name: 'British Airways Visa Signature Card',
    issuer: 'Chase',
    annualFee: 95,
    imageUrl: '/images/cards/british-airways.webp',
    benefits: [
      {
        catalogKey: 'benefit:british-airways:reward-flight-statement-credits',
        parentCatalogKey: 'card:british-airways',
        description: 'Up to $600 Annual Reward Flight Statement Credits ($100 Econ/PE or $200 Biz/First, up to 3x/year)',
        category: 'Travel',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
        occurrencesInCycle: 3,
      },
      {
        catalogKey: 'benefit:british-airways:travel-together-ticket-after-30k-spend',
        parentCatalogKey: 'card:british-airways',
        description: 'Travel Together Ticket (after $30,000 calendar-year spend)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:marriott-bountiful',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/bountiful',
    lastVerifiedAt: '2026-12-06',
    name: 'Marriott Bonvoy Bountiful Credit Card',
    issuer: 'Chase',
    annualFee: 250,
    imageUrl: '/images/cards/marriott-bountiful.webp',
    benefits: [
      {
        catalogKey: 'benefit:marriott-bountiful:50k-free-night-award-after-15k-spend',
        parentCatalogKey: 'card:marriott-bountiful',
        description: 'Free Night Award up to 50,000 Points (after $15,000 calendar-year spend)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:aer-lingus',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/avios/aer-lingus',
    lastVerifiedAt: '2026-12-09',
    name: 'Aer Lingus Visa Signature Card',
    issuer: 'Chase',
    annualFee: 95,
    imageUrl: '/images/cards/aer-lingus.webp',
    benefits: [
      {
        catalogKey: 'benefit:aer-lingus:2500-anniversary-avios',
        parentCatalogKey: 'card:aer-lingus',
        description: '2,500 Anniversary Bonus Avios',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:aer-lingus:economy-companion-ticket-after-30k-spend',
        parentCatalogKey: 'card:aer-lingus',
        description: 'Economy Companion Ticket (after $30,000 calendar-year spend)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:iberia',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/avios/iberia',
    lastVerifiedAt: '2026-12-29',
    name: 'Iberia Visa Signature Card',
    issuer: 'Chase',
    annualFee: 95,
    imageUrl: '/images/cards/iberia.webp',
    benefits: [
      {
        catalogKey: 'benefit:iberia:2500-anniversary-avios',
        parentCatalogKey: 'card:iberia',
        description: '2,500 Anniversary Bonus Avios',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:iberia:1000-discount-voucher-after-30k-spend',
        parentCatalogKey: 'card:iberia',
        issuerSourceUrl: 'https://creditcards.chase.com/avios/iberia',
        lastVerifiedAt: '2026-12-21',
        description: '$1,000 Iberia Flight Discount Voucher for 2 Tickets (after $30,000 calendar-year spend)',
        category: 'Travel',
        maxAmount: 1000,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },

  {
    catalogKey: 'card:citi-strata-elite',
    issuerSourceUrl: 'https://www.citi.com/credit-cards/citi-strata-elite-credit-card',
    lastVerifiedAt: '2026-12-06',
    name: 'Citi Strata Elite',
    issuer: 'Citi',
    annualFee: 595,
    imageUrl: '/images/cards/citi-strata-elite.webp',
    benefits: [
      {
        catalogKey: 'benefit:citi-strata-elite:up-to-300-annual-hotel-benefit-2-nights-via-citi-travel',
        parentCatalogKey: 'card:citi-strata-elite',
        description: 'Up to $300 Annual Hotel Benefit (2+ nights via Citi Travel)',
        category: 'Travel',
        maxAmount: 300,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:citi-strata-elite:up-to-200-annual-splurge-credit-select-brands',
        parentCatalogKey: 'card:citi-strata-elite',
        description: 'Up to $200 Annual Splurge Credit℠ (select brands)',
        category: 'Shopping',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:citi-strata-elite:up-to-100-blacklane-credit-jan-jun',
        parentCatalogKey: 'card:citi-strata-elite',
        description: 'Up to $100 Blacklane® Credit (Jan-Jun)',
        category: 'Transportation',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:citi-strata-elite:up-to-100-blacklane-credit-jul-dec',
        parentCatalogKey: 'card:citi-strata-elite',
        description: 'Up to $100 Blacklane® Credit (Jul-Dec)',
        category: 'Transportation',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:citi-strata-elite:4-admirals-club-citi-strata-elite-passes-american-airlines',
        parentCatalogKey: 'card:citi-strata-elite',
        description: '4 Admirals Club® Citi Strata Elite℠ Passes (American Airlines)',
        category: 'Travel',
        maxAmount: 300,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:citi-strata-elite:up-to-120-global-entry-or-tsa-precheck-application-fee-credit-every-4-years',
        parentCatalogKey: 'card:citi-strata-elite',
        description: 'Up to $120 Global Entry or TSA PreCheck® Application Fee Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:citi-strata-premier',
    issuerSourceUrl: 'https://www.citi.com/credit-cards/citi-strata-premier-credit-card',
    lastVerifiedAt: '2026-12-06',
    name: 'Citi Strata Premier',
    issuer: 'Citi',
    annualFee: 95,
    imageUrl: '/images/cards/citi-strata-premier.webp',
    benefits: [
      {
        catalogKey: 'benefit:citi-strata-premier:100-annual-hotel-benefit',
        parentCatalogKey: 'card:citi-strata-premier',
        description: '$100 Annual Hotel Benefit (single $500+ stay via Citi Travel)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:citi-aadvantage-executive',
    effectiveFrom: '2026-08-23',
    issuerSourceUrl: 'https://www.citi.com/credit-cards/citi-aadvantage-executive-world-legend-mastercard',
    lastVerifiedAt: '2026-12-06',
    name: 'Citi / AAdvantage Executive World Legend Mastercard',
    issuer: 'Citi',
    annualFee: 695,
    imageUrl: '/images/cards/citi-aadvantage-executive.webp',
    benefits: [
      {
        catalogKey: 'benefit:citi-aadvantage-executive:american-airlines-vacations-credit:calendar-half-h1',
        parentCatalogKey: 'card:citi-aadvantage-executive',
        effectiveFrom: '2026-08-23',
        description: '$250 American Airlines Vacations Credit (Jan-Jun; 2+ travel components)',
        category: 'Travel',
        maxAmount: 250,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-executive:american-airlines-vacations-credit:calendar-half-h2',
        parentCatalogKey: 'card:citi-aadvantage-executive',
        effectiveFrom: '2026-08-23',
        description: '$250 American Airlines Vacations Credit (Jul-Dec; 2+ travel components)',
        category: 'Travel',
        maxAmount: 250,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-executive:inkind-dining-credit:calendar-half-h1',
        parentCatalogKey: 'card:citi-aadvantage-executive',
        effectiveFrom: '2026-08-23',
        description: '$100 Semi-Annual inKind Dining Credit (Jan-Jun; add card in inKind app)',
        category: 'Dining',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-executive:inkind-dining-credit:calendar-half-h2',
        parentCatalogKey: 'card:citi-aadvantage-executive',
        effectiveFrom: '2026-08-23',
        description: '$100 Semi-Annual inKind Dining Credit (Jul-Dec; add card in inKind app)',
        category: 'Dining',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-executive:inflight-and-admirals-club-credit:calendar-year',
        parentCatalogKey: 'card:citi-aadvantage-executive',
        effectiveFrom: '2026-08-23',
        description: '$100 Annual Inflight and Admirals Club Purchase Credit',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-executive:lyft-credit:calendar-month',
        parentCatalogKey: 'card:citi-aadvantage-executive',
        effectiveFrom: '2026-08-23',
        description: '$15 Monthly Lyft Credit (after 3 eligible rides in the calendar month)',
        category: 'Transportation',
        maxAmount: 15,
        frequency: 'MONTHLY',
        percentage: 0,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-executive:avis-budget-prepaid-rental-credit:calendar-year',
        parentCatalogKey: 'card:citi-aadvantage-executive',
        description: '$120 Annual Avis or Budget Prepaid Car Rental Credit (book on avis.com or budget.com)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-executive:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:citi-aadvantage-executive',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-executive:omni-annual-free-night-award:calendar-year',
        parentCatalogKey: 'card:citi-aadvantage-executive',
        effectiveFrom: '2026-08-23',
        description: 'Omni Hotels & Resorts Annual Free Night Award (after 2+ night direct stay; Omni Champion enrollment required)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:citi-aadvantage-globe',
    issuerSourceUrl: 'https://creditcards.aa.com/credit-cards/citi-globe-card-american-airlines-direct/',
    lastVerifiedAt: '2026-12-29',
    name: 'Citi / AAdvantage Globe Mastercard',
    issuer: 'Citi',
    annualFee: 350,
    imageUrl: '/images/cards/citi-aadvantage-globe.webp',
    benefits: [
      {
        catalogKey: 'benefit:citi-aadvantage-globe:4-admirals-club-globe-passes',
        parentCatalogKey: 'card:citi-aadvantage-globe',
        description: '4 Admirals Club Globe Passes (calendar year)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-globe:240-annual-turo-credit',
        parentCatalogKey: 'card:citi-aadvantage-globe',
        description: '$240 Annual Turo Credit (up to $30 per completed trip; link card at Turo.com/Globe)',
        category: 'Transportation',
        maxAmount: 240,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-globe:100-annual-inflight-credit',
        parentCatalogKey: 'card:citi-aadvantage-globe',
        description: '$100 Annual American Airlines Inflight Credit',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-globe:100-annual-splurge-credit',
        parentCatalogKey: 'card:citi-aadvantage-globe',
        description: '$100 Annual Splurge Credit (select brands)',
        category: 'Shopping',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-globe:annual-companion-certificate',
        parentCatalogKey: 'card:citi-aadvantage-globe',
        description: 'American Airlines Companion Certificate on renewal from year two ($99 plus taxes/fees)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:citi-aadvantage-globe:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:citi-aadvantage-globe',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:citi-aadvantage-platinum-select',
    issuerSourceUrl: 'https://www.citi.com/credit-cards/citi-aadvantage-platinum-select-world-elite-mastercard',
    lastVerifiedAt: '2026-12-29',
    name: 'Citi / AAdvantage Platinum Select World Elite Mastercard',
    issuer: 'Citi',
    annualFee: 99,
    imageUrl: '/images/cards/citi-aadvantage-platinum-select.webp',
    upcomingChanges: [
      {
        effectiveOn: '2027-01-24',
        summary: 'Annual fee increases from $99 to $150 ($0 intro first 12 months); adds $100 annual inflight credit, $120 Global Entry/TSA PreCheck credit, Walmart+ membership, 50% off FOX One, and increases AA flight discount from $125 to $150.',
        annualFee: 150,
        sourceUrl: 'https://www.citi.com/credit-cards/citi-aadvantage-platinum-select-world-elite-mastercard',
      },
    ],
    benefits: [
      {
        catalogKey: 'benefit:citi-aadvantage-platinum-select:180-annual-turo-credit',
        parentCatalogKey: 'card:citi-aadvantage-platinum-select',
        description: '$180 Annual Turo Credit (up to $30 per completed trip, max 6 trips per calendar year)',
        category: 'Transportation',
        maxAmount: 180,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-platinum-select:aa-flight-discount-after-20000-spend',
        parentCatalogKey: 'card:citi-aadvantage-platinum-select',
        description: '$125 American Airlines Flight Discount after $20,000 cardmembership-year spend and renewal (increases to $150 on 1/24/2027)',
        category: 'Travel',
        maxAmount: 125,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        upcomingChanges: [
          {
            effectiveOn: '2027-01-24',
            summary: 'American Airlines flight discount after $20,000 cardmembership-year spend and renewal increases from $125 to $150.',
            maxAmount: 150,
            sourceUrl: 'https://www.citi.com/credit-cards/citi-aadvantage-platinum-select-world-elite-mastercard',
            description: '$150 American Airlines Flight Discount after $20,000 cardmembership-year spend and renewal',
          },
        ],
      },
      {
        catalogKey: 'benefit:citi-aadvantage-platinum-select:100-annual-inflight-credit',
        parentCatalogKey: 'card:citi-aadvantage-platinum-select',
        effectiveFrom: '2027-01-24',
        description: '$100 Annual American Airlines Inflight Credit (food, drinks, Wi-Fi)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-platinum-select:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:citi-aadvantage-platinum-select',
        effectiveFrom: '2027-01-24',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-platinum-select:annual-walmart-plus-membership',
        parentCatalogKey: 'card:citi-aadvantage-platinum-select',
        effectiveFrom: '2027-01-24',
        description: 'Complimentary Annual Walmart+ Membership ($98 value)',
        category: 'Membership',
        maxAmount: 98,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:citi-aadvantage-platinum-select:fox-one-annual-subscription-discount',
        parentCatalogKey: 'card:citi-aadvantage-platinum-select',
        effectiveFrom: '2027-01-24',
        description: '50% Off Annual FOX One Subscription',
        category: 'Entertainment',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 50,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:citi-aadvantage-business',
    issuerSourceUrl: 'https://www.citi.com/credit-cards/citi-aadvantage-business-credit-card',
    lastVerifiedAt: '2026-12-29',
    name: 'Citi / AAdvantage Business World Elite Mastercard',
    issuer: 'Citi',
    annualFee: 99,
    imageUrl: '/images/cards/citi-aadvantage-business.webp',
    upcomingChanges: [
      {
        effectiveOn: '2027-01-24',
        summary: 'Annual fee increases from $99 to $150 ($0 intro first 12 months); adds $100 annual inflight credit, $120 Global Entry/TSA PreCheck credit, 25% off Melio subscription, selectable 2x business category, and travel protections.',
        annualFee: 150,
        sourceUrl: 'https://www.citi.com/credit-cards/citi-aadvantage-business-credit-card',
      },
    ],
    benefits: [
      {
        catalogKey: 'benefit:citi-aadvantage-business:annual-companion-certificate-after-30000-spend',
        parentCatalogKey: 'card:citi-aadvantage-business',
        description: 'American Airlines Companion Certificate after $30,000 cardmembership-year spend and renewal ($99 plus taxes/fees)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:citi-aadvantage-business:100-annual-inflight-credit',
        parentCatalogKey: 'card:citi-aadvantage-business',
        effectiveFrom: '2027-01-24',
        description: '$100 Annual American Airlines Inflight Credit (food, drinks, Wi-Fi)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-business:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:citi-aadvantage-business',
        effectiveFrom: '2027-01-24',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:citi-aadvantage-business:melio-subscription-discount',
        parentCatalogKey: 'card:citi-aadvantage-business',
        effectiveFrom: '2027-01-24',
        description: '25% Off Melio Subscription Plan',
        category: 'Business Services',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 25,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:citi-aadvantage-mileup',
    issuerSourceUrl: 'https://www.citi.com/credit-cards/aadvantage-mile-up-credit-card',
    lastVerifiedAt: '2026-12-06',
    name: 'American Airlines AAdvantage MileUp Card',
    issuer: 'Citi',
    annualFee: 0,
    imageUrl: '/images/cards/citi-aadvantage-mileup.webp',
    benefits: [],
  },
  {
    catalogKey: 'card:venture-x',
    issuerSourceUrl: 'https://www.capitalone.com/credit-cards/venture-x/',
    lastVerifiedAt: '2026-12-14',
    name: 'Capital One Venture X',
    issuer: 'Capital One',
    annualFee: 395,
    imageUrl: '/images/cards/venture-x.webp',
    benefits: [
      {
        catalogKey: 'benefit:venture-x:300-annual-travel-credit-via-capital-one-travel',
        parentCatalogKey: 'card:venture-x',
        description: '$300 Annual Travel Credit (via Capital One Travel)',
        category: 'Travel',
        maxAmount: 300,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:venture-x:10-000-anniversary-bonus-miles',
        parentCatalogKey: 'card:venture-x',
        description: '10,000 Anniversary Bonus Miles',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:venture-x:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:venture-x',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:venture-x-business',
    issuerSourceUrl: 'https://www.capitalone.com/small-business/credit-cards/venture-x-business/',
    lastVerifiedAt: '2026-12-06',
    name: 'Capital One Venture X Business',
    issuer: 'Capital One',
    annualFee: 395,
    imageUrl: '/images/cards/venture-x-business.webp',
    benefits: [
      {
        catalogKey: 'benefit:venture-x-business:300-annual-travel-credit-via-capital-one-business-travel',
        parentCatalogKey: 'card:venture-x-business',
        description: '$300 Annual Travel Credit (via Capital One Business Travel)',
        category: 'Travel',
        maxAmount: 300,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:venture-x-business:10-000-anniversary-bonus-miles',
        parentCatalogKey: 'card:venture-x-business',
        description: '10,000 Anniversary Bonus Miles',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:venture-x-business:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:venture-x-business',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:venture-business',
    issuerSourceUrl: 'https://www.capitalone.com/small-business/credit-cards/venture-business/',
    lastVerifiedAt: '2026-12-06',
    effectiveFrom: '2026-04-01',
    name: 'Capital One Venture Business',
    issuer: 'Capital One',
    annualFee: 95,
    imageUrl: '/images/cards/venture-business.webp',
    benefits: [
      {
        catalogKey: 'benefit:venture-business:50-annual-business-travel-credit',
        parentCatalogKey: 'card:venture-business',
        description: '$50 Annual Travel Credit (via Capital One Business Travel)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:venture-business:50-annual-software-and-advertising-credit',
        parentCatalogKey: 'card:venture-business',
        description: '$50 Annual Software & Advertising Statement Credit (select merchants)',
        category: 'Business Services',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:venture-business:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:venture-business',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:venture-rewards',
    issuerSourceUrl: 'https://www.capitalone.com/credit-cards/venture/',
    lastVerifiedAt: '2026-12-06',
    name: 'Capital One Venture Rewards',
    issuer: 'Capital One',
    annualFee: 95,
    imageUrl: '/images/cards/venture-rewards.webp',
    benefits: [
      {
        catalogKey: 'benefit:venture-rewards:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:venture-rewards',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:spark-cash-plus',
    issuerSourceUrl: 'https://www.capitalone.com/small-business/credit-cards/spark-cash-plus/',
    lastVerifiedAt: '2026-12-06',
    name: 'Capital One Spark Cash Plus',
    issuer: 'Capital One',
    annualFee: 150,
    imageUrl: '/images/cards/spark-cash-plus.webp',
    benefits: [
      {
        catalogKey: 'benefit:spark-cash-plus:150-annual-fee-refund-after-150000-spend',
        parentCatalogKey: 'card:spark-cash-plus',
        description: '$150 Annual Fee Refund (after $150,000 annual spend)',
        category: 'Business Services',
        maxAmount: 150,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:costco-anywhere-visa',
    issuerSourceUrl: 'https://www.citi.com/credit-cards/citi-costco-anywhere-visa-credit-card',
    lastVerifiedAt: '2026-12-06',
    name: 'Costco Anywhere Visa Card by Citi',
    issuer: 'Citi',
    annualFee: 0,
    imageUrl: '/images/cards/costco-anywhere-visa.webp',
    benefits: [
      {
        catalogKey: 'benefit:costco-anywhere-visa:annual-costco-reward-certificate-redemption',
        parentCatalogKey: 'card:costco-anywhere-visa',
        description: 'Annual Costco Cash Back Reward Certificate (issued after Feb statement; expires Dec 31, in-warehouse only)',
        category: 'Rewards',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 2,
        fixedCycleDurationMonths: 11,
      },
    ],
  },
  {
    catalogKey: 'card:citi-custom-cash',
    issuerSourceUrl: 'https://www.citi.com/credit-cards/citi-custom-cash-credit-card',
    lastVerifiedAt: '2026-12-06',
    name: 'Citi Custom Cash Card',
    issuer: 'Citi',
    annualFee: 0,
    imageUrl: '/images/cards/citi-custom-cash.webp',
    benefits: [
      {
        catalogKey: 'benefit:citi-custom-cash:5-percent-top-eligible-category-up-to-500-spend',
        parentCatalogKey: 'card:citi-custom-cash',
        description: '5% Cash Back on Top Eligible Category (up to $500 spend per billing cycle)',
        category: 'Rewards',
        maxAmount: 25,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
    ],
  },
  {
    catalogKey: 'card:citi-strata',
    issuerSourceUrl: 'https://www.citi.com/credit-cards/citi-strata-credit-card',
    lastVerifiedAt: '2026-12-06',
    name: 'Citi Strata Card',
    issuer: 'Citi',
    annualFee: 0,
    imageUrl: '/images/cards/citi-strata.webp',
    benefits: [
      {
        catalogKey: 'benefit:citi-strata:quarterly-3x-self-select-category-selection',
        parentCatalogKey: 'card:citi-strata',
        description: 'Choose Quarterly 3x Self-Select Category (Fitness, Streaming, Live Entertainment, Cosmetics/Salons, or Pet Supplies)',
        category: 'Rewards',
        maxAmount: 0,
        frequency: 'QUARTERLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 3,
      },
    ],
  },

  {
    catalogKey: 'card:alaska-visa',
    issuerSourceUrl: 'https://www.alaskaair.com/atmosrewards/content/credit-cards/visa-ascent',
    lastVerifiedAt: '2026-12-09',
    openDrift: 'Product was formally rebranded to Atmos Rewards Ascent Visa Signature Card (card:atmos-ascent). Retain card:alaska-visa as a legacy alias for existing user wallets while directing new users to card:atmos-ascent.',
    name: 'Alaska Airlines Visa Signature® credit card',
    issuer: 'Bank of America',
    annualFee: 95,
    imageUrl: '/images/cards/alaska-visa.webp',
    benefits: [
      {
        catalogKey: 'benefit:alaska-visa:alaska-s-famous-companion-fare-from-122',
        parentCatalogKey: 'card:alaska-visa',
        description: "Alaska's Famous Companion Fare™ ($99 + taxes/fees from $23; requires $6,000 prior-anniversary-year spend; rebranded to Atmos Ascent)",
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:alaska-visa:100-alaska-lounge-plus-membership-discount',
        parentCatalogKey: 'card:alaska-visa',
        description: '$100 Annual Alaska Lounge+ Membership Discount',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:atmos-ascent',
    issuerSourceUrl: 'https://www.alaskaair.com/atmosrewards/content/credit-cards/visa-ascent',
    lastVerifiedAt: '2026-12-09',
    name: 'Atmos Rewards Ascent Visa Signature Card',
    issuer: 'Bank of America',
    annualFee: 95,
    imageUrl: '/images/cards/atmos-ascent.webp',
    benefits: [
      {
        catalogKey: 'benefit:atmos-ascent:99-companion-fare-annual-plus-taxes-from-23',
        parentCatalogKey: 'card:atmos-ascent',
        description: '$99 Companion Fare (Annual, plus taxes/fees from $23; requires $6,000 spend in prior anniversary year)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:atmos-ascent:100-alaska-lounge-plus-membership-discount',
        parentCatalogKey: 'card:atmos-ascent',
        description: '$100 Annual Alaska Lounge+ Membership Discount',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:atmos-summit',
    issuerSourceUrl: 'https://www.alaskaair.com/atmosrewards/content/credit-cards/visa-summit',
    lastVerifiedAt: '2026-12-09',
    name: 'Atmos Rewards Summit Visa Infinite Card',
    issuer: 'Bank of America',
    annualFee: 395,
    imageUrl: '/images/cards/atmos-summit.webp',
    benefits: [
      {
        catalogKey: 'benefit:atmos-summit:2-alaska-lounge-passes-quarterly:calendar-quarter',
        replacesCatalogKey: 'benefit:atmos-summit:8-alaska-lounge-passes-annual',
        parentCatalogKey: 'card:atmos-summit',
        description: '2 Alaska Lounge Passes per Quarter (8/year; expire at quarter-end)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'QUARTERLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 3,
      },
      {
        catalogKey: 'benefit:atmos-summit:8-inflight-wifi-passes-quarterly',
        parentCatalogKey: 'card:atmos-summit',
        description: '2 Inflight Wi-Fi Passes per Quarter (8/year; expire at quarter-end)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'QUARTERLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 3,
      },
      {
        catalogKey: 'benefit:atmos-summit:50-travel-delay-credit-per-qualifying-delay',
        parentCatalogKey: 'card:atmos-summit',
        description: '$50 Instant Travel Delay Flight Voucher (2+ hour delay or cancellation within 24h on Alaska)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'ONE_TIME',
        percentage: 0,
      },
      {
        catalogKey: 'benefit:atmos-summit:10-000-annual-bonus-atmos-points',
        parentCatalogKey: 'card:atmos-summit',
        description: '10,000 Anniversary Status Points (Elite-Qualifying)',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:atmos-summit:global-companion-award-annual',
        parentCatalogKey: 'card:atmos-summit',
        description: '25,000-Point Global Companion Award (Annual on Anniversary; +100k Award at $60k Spend)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:atmos-summit:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:atmos-summit',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:atmos-business',
    issuerSourceUrl: 'https://www.alaskaair.com/atmosrewards/content/credit-cards/visa-small-business',
    lastVerifiedAt: '2026-12-09',
    effectiveFrom: '2026-11-18',
    openDrift: 'On 2026-11-18 Bank of America refreshed Atmos Business to a flat $195 fee (free employee cards), removed the $99 Companion Fare for new accounts, and added 4 quarterly Alaska Lounge passes, $120 Global Entry/TSA PreCheck, and $50 instant travel delay vouchers. Accounts opened before 2026-11-18 remain grandfathered at $95 ($70 company + $25/card) with the $99 Companion Fare unless switched.',
    name: 'Atmos Rewards Visa Business Card',
    issuer: 'Bank of America',
    annualFee: 195,
    imageUrl: '/images/cards/atmos-business.webp',
    benefits: [
      {
        catalogKey: 'benefit:atmos-business:4-alaska-lounge-passes-quarterly',
        parentCatalogKey: 'card:atmos-business',
        effectiveFrom: '2026-11-18',
        description: '1 Alaska Lounge Pass per Quarter (4/year; expires at quarter-end; refreshed $195 card)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'QUARTERLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 3,
      },
      {
        catalogKey: 'benefit:atmos-business:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:atmos-business',
        effectiveFrom: '2026-11-18',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years; refreshed $195 card)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:atmos-business:50-travel-delay-credit-per-qualifying-delay',
        parentCatalogKey: 'card:atmos-business',
        effectiveFrom: '2026-11-18',
        description: '$50 Instant Travel Delay Credit Voucher (2+ hour delay/cancellation; refreshed $195 card)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'ONE_TIME',
        percentage: 0,
      },
    ],
  },
  {
    catalogKey: 'card:bilt-blue',
    issuerSourceUrl: 'https://www.bilt.com/card',
    lastVerifiedAt: '2026-12-15',
    name: 'Bilt Blue Card',
    issuer: 'Bilt',
    annualFee: 0,
    imageUrl: '/images/cards/bilt-blue.webp',
    benefits: [],
  },
  {
    catalogKey: 'card:bilt-obsidian',
    issuerSourceUrl: 'https://www.bilt.com/card',
    lastVerifiedAt: '2026-12-29',
    name: 'Bilt Obsidian Card',
    issuer: 'Bilt',
    annualFee: 95,
    imageUrl: '/images/cards/bilt-obsidian.webp',
    benefits: [
      {
        catalogKey: 'benefit:bilt-obsidian:100-annual-bilt-cash-credit:anniversary',
        parentCatalogKey: 'card:bilt-obsidian',
        effectiveFrom: '2027-01-01',
        issuerSourceUrl: biltOfferTerms,
        balanceExpiry: 'MONTH_END_12_MONTHS_AFTER_EARNING',
        usageTips: biltTransitionTips,
        description: '$100 Annual Bilt Cash Credit (at opening or Bilt anniversary, excludes Legacy Election)',
        category: 'Bonus',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:bilt-obsidian:50-semi-annual-bilt-travel-hotel-credit-jan-jun',
        parentCatalogKey: 'card:bilt-obsidian',
        ...biltObsidianHotel,
        description: '$50 Semi-Annual Bilt Travel Hotel Credit (Jan-Jun; 2-night minimum stay)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:bilt-obsidian:50-semi-annual-bilt-travel-hotel-credit-jul-dec',
        parentCatalogKey: 'card:bilt-obsidian',
        ...biltObsidianHotel,
        description: '$50 Semi-Annual Bilt Travel Hotel Credit (Jul-Dec; 2-night minimum stay)',
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
    ],
  },
  {
    catalogKey: 'card:bilt-palladium',
    issuerSourceUrl: 'https://www.bilt.com/card',
    lastVerifiedAt: '2026-12-29',
    name: 'Bilt Palladium Card',
    issuer: 'Bilt',
    annualFee: 495,
    imageUrl: '/images/cards/bilt-palladium.webp',
    benefits: [
      {
        catalogKey: 'benefit:bilt-palladium:600-annual-bilt-cash-credit:anniversary',
        parentCatalogKey: 'card:bilt-palladium',
        effectiveFrom: '2027-01-01',
        issuerSourceUrl: biltOfferTerms,
        balanceExpiry: 'MONTH_END_12_MONTHS_AFTER_EARNING',
        usageTips: biltTransitionTips,
        description: '$600 Annual Bilt Cash Credit (at opening or Bilt anniversary, excludes Legacy Election)',
        category: 'Bonus',
        maxAmount: 600,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:bilt-palladium:200-semi-annual-bilt-travel-hotel-credit-jan-jun',
        parentCatalogKey: 'card:bilt-palladium',
        ...biltPalladiumHotel,
        description: '$200 Semi-Annual Bilt Travel Hotel Credit (Jan-Jun; 2-night minimum stay)',
        category: 'Travel',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:bilt-palladium:200-semi-annual-bilt-travel-hotel-credit-jul-dec',
        parentCatalogKey: 'card:bilt-palladium',
        ...biltPalladiumHotel,
        description: '$200 Semi-Annual Bilt Travel Hotel Credit (Jul-Dec; 2-night minimum stay)',
        category: 'Travel',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:bilt-palladium:200-annual-bilt-cash-credit',
        parentCatalogKey: 'card:bilt-palladium',
        issuerSourceUrl: biltOfferTerms,
        sunsetAfter: '2026-12-31',
        sunsetScope: 'NEW_ACCOUNTS',
        balanceExpiry: 'MONTH_END_12_MONTHS_AFTER_EARNING',
        upcomingChanges: [
          {
            effectiveOn: '2027-01-01',
            summary: 'The $200 Bilt Cash and $400 in hotel credits become $600 in annual Bilt Cash at the first Bilt anniversary on or after January 1, 2027 unless you make a Legacy Election before that anniversary.',
            sourceUrl: biltOfferTerms,
          },
        ],
        usageTips: ['Palladium issues $200 at opening and each Bilt anniversary under the original terms. Check your Bilt app for each balance expiration date.'],
        description: '$200 Annual Bilt Cash Credit (expires at month-end 12 months after earning)',
        category: 'Bonus',
        maxAmount: 200,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:bilt-palladium:priority-pass-select-membership',
        parentCatalogKey: 'card:bilt-palladium',
        description: 'Priority Pass Select Membership (unlimited lounge visits; excludes restaurants)',
        usageTips: [
          'Enroll in Priority Pass Select through your card issuer before traveling. Restaurant visits are excluded.',
          'Palladium includes unlimited lounge visits. Check guest limits before traveling.',
        ],
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:discover-it',
    issuerSourceUrl: 'https://www.discover.com/credit-cards/cash-back/it-card/',
    lastVerifiedAt: '2026-12-15',
    name: 'Discover it Cash Back',
    issuer: 'Discover',
    annualFee: 0,
    imageUrl: '/images/cards/discover-it.webp',
    benefits: [
      {
        catalogKey: 'benefit:discover-it:activate-5-quarterly-categories-up-to-1-500-spend',
        parentCatalogKey: 'card:discover-it',
        description: 'Activate 5% Quarterly Categories (up to $1,500 spend)',
        category: 'Rewards',
        maxAmount: 75,
        frequency: 'QUARTERLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 3,
      },
    ],
  },
  {
    catalogKey: 'card:hsbc-elite',
    issuerSourceUrl: 'https://www.us.hsbc.com/credit-cards/products/elite/',
    lastVerifiedAt: '2026-12-29',
    name: 'HSBC Elite Credit Card',
    issuer: 'HSBC',
    annualFee: 495,
    imageUrl: '/images/cards/hsbc-elite.webp',
    benefits: [
      {
        catalogKey: 'benefit:hsbc-elite:400-annual-travel-credit-hsbc-travel-bookings:calendar-year',
        replacesCatalogKey: 'benefit:hsbc-elite:400-annual-travel-credit-hsbc-travel-bookings',
        parentCatalogKey: 'card:hsbc-elite',
        description: '$400 Annual Travel Credit ($100 per $2,000 spent on HSBC Travel; up to $400/calendar year)',
        category: 'Travel',
        maxAmount: 400,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:hsbc-elite:10-monthly-rideshare-credit',
        parentCatalogKey: 'card:hsbc-elite',
        description: '$10 Monthly Rideshare & Taxi Credit (automatic; MCC 4121)',
        category: 'Transportation',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:hsbc-elite:10-monthly-instacart-credit-second-order',
        parentCatalogKey: 'card:hsbc-elite',
        sunsetAfter: '2027-01-31',
        description: '$10 Monthly Instacart Credit (second order; World Elite Mastercard; through 1/31/2027)',
        category: 'Grocery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:hsbc-elite:5-monthly-lyft-credit-after-3-rides',
        parentCatalogKey: 'card:hsbc-elite',
        sunsetAfter: '2027-01-31',
        description: '$5 Monthly Lyft Credit (after 3 rides; World Elite Mastercard; through 1/31/2027)',
        category: 'Transportation',
        maxAmount: 5,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:hsbc-elite:3-monthly-peacock-credit',
        parentCatalogKey: 'card:hsbc-elite',
        issuerSourceUrl: 'https://www.peacocktv.com/mastercard',
        lastVerifiedAt: '2026-12-29',
        sunsetAfter: '2027-12-31',
        description: '$3 Monthly Peacock Credit (World Elite Mastercard; through 12/31/2027)',
        category: 'Entertainment',
        maxAmount: 3,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:hsbc-elite:120-security-screening-credit-global-entry-tsa-precheck-every-4-5-years',
        parentCatalogKey: 'card:hsbc-elite',
        description: '$120 Security Screening Credit (Global Entry, TSA PreCheck, CLEAR TSA PreCheck, or NEXUS; every 4.5 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 54,
      },
      {
        catalogKey: 'benefit:hsbc-elite:priority-pass-select-membership',
        parentCatalogKey: 'card:hsbc-elite',
        description: 'Priority Pass Select Membership (Unlimited visits + 2 guests; includes Authorized Users)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:bofa-premium-rewards',
    issuerSourceUrl: 'https://www.bankofamerica.com/credit-cards/products/premium-rewards-credit-card/',
    lastVerifiedAt: '2026-12-14',
    name: 'Bank of America® Premium Rewards® Credit Card',
    issuer: 'Bank of America',
    annualFee: 95,
    imageUrl: '/images/cards/bofa-premium-rewards.webp',
    benefits: [
      {
        catalogKey: 'benefit:bofa-premium-rewards:100-annual-airline-incidental-credit',
        parentCatalogKey: 'card:bofa-premium-rewards',
        description: '$100 Annual Airline Incidental Statement Credit (domestic qualifying airlines; no airline selection required)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:bofa-premium-rewards:100-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:bofa-premium-rewards',
        description: '$100 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:bofa-premium-rewards-elite',
    issuerSourceUrl: 'https://www.bankofamerica.com/credit-cards/products/premium-rewards-elite-credit-card/',
    lastVerifiedAt: '2026-12-14',
    name: 'Bank of America® Premium Rewards® Elite Credit Card',
    issuer: 'Bank of America',
    annualFee: 550,
    imageUrl: '/images/cards/bofa-premium-rewards-elite.webp',
    benefits: [
      {
        catalogKey: 'benefit:bofa-premium-rewards-elite:300-annual-airline-incidental-credit',
        parentCatalogKey: 'card:bofa-premium-rewards-elite',
        description: '$300 Annual Airline Incidental Statement Credit (domestic qualifying airlines)',
        category: 'Travel',
        maxAmount: 300,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:bofa-premium-rewards-elite:150-annual-lifestyle-credit',
        parentCatalogKey: 'card:bofa-premium-rewards-elite',
        description: '$150 Annual Lifestyle Credit (streaming, food delivery, fitness subscriptions, rideshare)',
        category: 'Lifestyle',
        maxAmount: 150,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:bofa-premium-rewards-elite:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:bofa-premium-rewards-elite',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:bofa-premium-rewards-elite:4-priority-pass-select-memberships',
        parentCatalogKey: 'card:bofa-premium-rewards-elite',
        description: 'Up to 4 Priority Pass Select Memberships (Unlimited visits; primary + 3 guests/AUs)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:bofa-air-france-klm',
    issuerSourceUrl: 'https://www.bankofamerica.com/credit-cards/products/air-france-credit-card/',
    lastVerifiedAt: '2026-12-14',
    name: 'Air France KLM Visa Signature® Credit Card',
    issuer: 'Bank of America',
    annualFee: 89,
    imageUrl: '/images/cards/bofa-air-france-klm.webp',
    benefits: [
      {
        catalogKey: 'benefit:bofa-air-france-klm:5000-anniversary-bonus-miles',
        parentCatalogKey: 'card:bofa-air-france-klm',
        description: '5,000 Anniversary Bonus Miles (after $50+ in purchases during anniversary year)',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:bofa-air-france-klm:20-anniversary-flying-blue-xp',
        parentCatalogKey: 'card:bofa-air-france-klm',
        description: '20 Annual Flying Blue Experience Points (XP) on Account Anniversary',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:usbank-altitude-reserve',
    lastVerifiedAt: '2026-12-14',
    closedToNewApplicants: 'Closed to new applications since 2024-11; existing cardholders retain active benefits (product page redirects to generic U.S. Bank card hub).',
    name: 'U.S. Bank Altitude® Reserve Visa Infinite® Card',
    issuer: 'U.S. Bank',
    annualFee: 400,
    imageUrl: '/images/cards/usbank-altitude-reserve.webp',
    benefits: [
      {
        catalogKey: 'benefit:usbank-altitude-reserve:325-annual-travel-center-credit',
        parentCatalogKey: 'card:usbank-altitude-reserve',
        effectiveFrom: '2025-12-15',
        description: '$325 Annual U.S. Bank Travel Center Credit (prepaid portal bookings; dining & direct travel removed Dec 15, 2025)',
        category: 'Travel',
        maxAmount: 325,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:usbank-altitude-reserve:8-priority-pass-select-visits',
        parentCatalogKey: 'card:usbank-altitude-reserve',
        description: '8 Priority Pass Select Lounge Visits per Membership Year (cardholder/guests; excludes restaurants)',
        usageTips: [
          'Enroll in Priority Pass Select through your card issuer before traveling. Restaurant visits are excluded.',
          'Count cardholder and guest visits toward the eight lounge visits per membership year.',
        ],
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:usbank-altitude-reserve:100-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:usbank-altitude-reserve',
        description: '$100 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:usbank-altitude-connect',
    issuerSourceUrl: 'https://www.usbank.com/credit-cards/altitude-connect-visa-signature-credit-card.html',
    lastVerifiedAt: '2026-12-06',
    name: 'U.S. Bank Altitude® Connect Visa Signature® Card',
    issuer: 'U.S. Bank',
    annualFee: 0,
    imageUrl: '/images/cards/usbank-altitude-connect.webp',
    benefits: [
      {
        catalogKey: 'benefit:usbank-altitude-connect:4-priority-pass-select-visits',
        parentCatalogKey: 'card:usbank-altitude-connect',
        description: '4 Priority Pass Select Lounge Visits per Membership Year',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:usbank-altitude-connect:100-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:usbank-altitude-connect',
        description: '$100 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:usbank-shopper-cash-rewards',
    lastVerifiedAt: '2026-12-14',
    closedToNewApplicants: 'Closed to new applications since 2026-06-22; existing cardholders retain active 6% and 3% quarterly rewards (product page redirects to generic U.S. Bank card hub).',
    name: 'U.S. Bank Shopper Cash Rewards® Visa Signature® Card',
    issuer: 'U.S. Bank',
    annualFee: 95,
    imageUrl: '/images/cards/usbank-shopper-cash-rewards.webp',
    benefits: [
      {
        catalogKey: 'benefit:usbank-shopper-cash-rewards:select-quarterly-6-percent-retailers-and-3-percent-category',
        parentCatalogKey: 'card:usbank-shopper-cash-rewards',
        description: 'Select Quarterly 6% Retailers (2 stores, up to $1,500 spend) & 3% Everyday Category (up to $1,500 spend)',
        category: 'Rewards',
        maxAmount: 135,
        frequency: 'QUARTERLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 3,
      },
    ],
  },
  {
    catalogKey: 'card:wf-autograph-journey',
    issuerSourceUrl: 'https://creditcards.wellsfargo.com/cards/autograph-journey-visa-credit-card/',
    lastVerifiedAt: '2026-12-21',
    name: 'Wells Fargo Autograph Journey℠ Card',
    issuer: 'Wells Fargo',
    annualFee: 95,
    imageUrl: '/images/cards/wf-autograph-journey.webp',
    benefits: [
      {
        catalogKey: 'benefit:wf-autograph-journey:50-annual-airline-statement-credit',
        parentCatalogKey: 'card:wf-autograph-journey',
        ...autographAirlineCredit,
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:wf-one-key-plus',
    lastVerifiedAt: '2026-12-14',
    closedToNewApplicants: 'Unlisted / closed to new public applications on Wells Fargo; existing cardholders retain active benefits (prior issuerSourceUrl pointed to the $0 base One Key card and was removed).',
    name: 'One Key+™ Card',
    issuer: 'Wells Fargo',
    annualFee: 99,
    imageUrl: '/images/cards/wf-one-key-plus.webp',
    benefits: [
      {
        catalogKey: 'benefit:wf-one-key-plus:100-annual-onekeycash-anniversary-bonus',
        parentCatalogKey: 'card:wf-one-key-plus',
        description: '$100 Annual OneKeyCash Anniversary Bonus (Expedia, Hotels.com, Vrbo)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:wf-one-key-plus:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:wf-one-key-plus',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:wf-choice-privileges-select',
    issuerSourceUrl: 'https://creditcards.wellsfargo.com/cards/choice-hotels-privileges-select-mastercard/',
    lastVerifiedAt: '2026-12-09',
    name: 'Choice Privileges® Select Mastercard®',
    issuer: 'Wells Fargo',
    annualFee: 95,
    imageUrl: '/images/cards/wf-choice-privileges-select.webp',
    benefits: [
      {
        catalogKey: 'benefit:wf-choice-privileges-select:30000-anniversary-bonus-points',
        parentCatalogKey: 'card:wf-choice-privileges-select',
        description: '30,000 Anniversary Bonus Points',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:wf-choice-privileges-select:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:wf-choice-privileges-select',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:barclays-wyndham-earner-business',
    issuerSourceUrl: 'https://www.wyndhamrewardscreditcard.com/earner-business-card/',
    lastVerifiedAt: '2026-12-09',
    effectiveFrom: '2026-06-17',
    name: 'Wyndham Rewards Earner® Business Card',
    issuer: 'Barclays',
    annualFee: 149,
    imageUrl: '/images/cards/barclays-wyndham-earner-business.webp',
    benefits: [
      {
        catalogKey: 'benefit:barclays-wyndham-earner-business:15000-anniversary-bonus-points',
        parentCatalogKey: 'card:barclays-wyndham-earner-business',
        description: '15,000 Anniversary Bonus Points',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:barclays-wyndham-earner-business:65-annual-wholesale-club-credit',
        parentCatalogKey: 'card:barclays-wyndham-earner-business',
        effectiveFrom: '2026-06-17',
        description: "$65 Annual Wholesale Membership Club Credit (Costco, Sam's Club, BJ's)",
        category: 'Shopping',
        maxAmount: 65,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:barclays-wyndham-earner-business:50-annual-accounting-software-credit',
        parentCatalogKey: 'card:barclays-wyndham-earner-business',
        effectiveFrom: '2026-06-17',
        description: '$50 Annual Accounting Software Credit',
        category: 'Business Services',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
    ],
  },
  {
    catalogKey: 'card:barclays-wyndham-earner-plus',
    issuerSourceUrl: 'https://www.wyndhamrewardscreditcard.com/earner-plus-card/',
    lastVerifiedAt: '2026-12-29',
    effectiveFrom: '2026-06-17',
    name: 'Wyndham Rewards Earner® Plus Card',
    issuer: 'Barclays',
    annualFee: 95,
    imageUrl: '/images/cards/barclays-wyndham-earner-plus.webp',
    benefits: [
      {
        catalogKey: 'benefit:barclays-wyndham-earner-plus:15000-anniversary-bonus-points',
        parentCatalogKey: 'card:barclays-wyndham-earner-plus',
        effectiveFrom: '2026-06-17',
        description: '15,000 Anniversary Bonus Points',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:barclays-wyndham-earner-plus:25-semi-annual-meal-delivery-credit-jan-jun',
        parentCatalogKey: 'card:barclays-wyndham-earner-plus',
        effectiveFrom: '2026-06-17',
        description: '$25 Semi-Annual Meal Delivery Credit (Jan-Jun)',
        category: 'Food Delivery',
        maxAmount: 25,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:barclays-wyndham-earner-plus:25-semi-annual-meal-delivery-credit-jul-dec',
        parentCatalogKey: 'card:barclays-wyndham-earner-plus',
        effectiveFrom: '2026-06-17',
        description: '$25 Semi-Annual Meal Delivery Credit (Jul-Dec)',
        category: 'Food Delivery',
        maxAmount: 25,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
    ],
  },
  {
    catalogKey: 'card:barclays-wyndham-earner-premier',
    issuerSourceUrl: 'https://www.wyndhamrewardscreditcard.com/earner-premier-card/',
    lastVerifiedAt: '2026-12-29',
    effectiveFrom: '2026-06-17',
    name: 'Wyndham Rewards Earner® Premier Card',
    issuer: 'Barclays',
    annualFee: 395,
    imageUrl: '/images/cards/barclays-wyndham-earner-premier.webp',
    benefits: [
      {
        catalogKey: 'benefit:barclays-wyndham-earner-premier:30000-anniversary-bonus-points',
        parentCatalogKey: 'card:barclays-wyndham-earner-premier',
        effectiveFrom: '2026-06-17',
        description: '30,000 Anniversary Bonus Points',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:barclays-wyndham-earner-premier:100-annual-wyndham-hotel-credit',
        parentCatalogKey: 'card:barclays-wyndham-earner-premier',
        effectiveFrom: '2026-06-17',
        description: '$100 Annual Wyndham Hotel Statement Credit ($100+ aggregate Wyndham stay spend)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:barclays-wyndham-earner-premier:10-monthly-meal-delivery-credit',
        parentCatalogKey: 'card:barclays-wyndham-earner-premier',
        effectiveFrom: '2026-06-17',
        description: '$10 Monthly Meal Delivery Credit ($120/year)',
        category: 'Food Delivery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:barclays-wyndham-earner-premier:100-annual-streaming-credit',
        parentCatalogKey: 'card:barclays-wyndham-earner-premier',
        effectiveFrom: '2026-06-17',
        description: '$100 Annual Streaming Services Credit',
        category: 'Entertainment',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:barclays-wyndham-earner-premier:65-annual-wholesale-club-credit',
        parentCatalogKey: 'card:barclays-wyndham-earner-premier',
        effectiveFrom: '2026-06-17',
        description: '$65 Annual Wholesale Membership Club Credit',
        category: 'Shopping',
        maxAmount: 65,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:barclays-wyndham-earner-premier:95-wyndham-rewards-insider-membership',
        parentCatalogKey: 'card:barclays-wyndham-earner-premier',
        effectiveFrom: '2026-06-17',
        description: 'Complimentary Wyndham Rewards Insider Membership ($95/year value)',
        category: 'Travel',
        maxAmount: 95,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:barclays-wyndham-earner-premier:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:barclays-wyndham-earner-premier',
        effectiveFrom: '2026-06-17',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:barclays-jetblue-plus',
    issuerSourceUrl: 'https://www.jetbluepluscard.com/',
    lastVerifiedAt: '2026-12-29',
    name: 'JetBlue Plus Card',
    issuer: 'Barclays',
    annualFee: 99,
    imageUrl: '/images/cards/barclays-jetblue-plus.webp',
    benefits: [
      {
        catalogKey: 'benefit:barclays-jetblue-plus:100-annual-jetblue-vacations-credit',
        parentCatalogKey: 'card:barclays-jetblue-plus',
        description: '$100 Annual JetBlue Vacations Statement Credit ($100+ package booked via JetBlue Vacations)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:barclays-jetblue-plus:5000-anniversary-bonus-points',
        parentCatalogKey: 'card:barclays-jetblue-plus',
        description: '5,000 Anniversary Bonus TrueBlue Points',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:barclays-jetblue-premier',
    issuerSourceUrl: 'https://www.jetbluepremiercard.com/',
    lastVerifiedAt: '2026-12-29',
    name: 'JetBlue Premier Card',
    issuer: 'Barclays',
    annualFee: 499,
    imageUrl: '/images/cards/barclays-jetblue-premier.webp',
    benefits: [
      {
        catalogKey: 'benefit:barclays-jetblue-premier:300-annual-trueblue-travel-credit',
        parentCatalogKey: 'card:barclays-jetblue-premier',
        description: '$300 Annual TrueBlue Travel Credit (formerly Paisly; no minimum spend restriction)',
        category: 'Travel',
        maxAmount: 300,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:barclays-jetblue-premier:5000-anniversary-bonus-points',
        parentCatalogKey: 'card:barclays-jetblue-premier',
        description: '5,000 Anniversary Bonus TrueBlue Points',
        category: 'Bonus',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:barclays-jetblue-premier:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:barclays-jetblue-premier',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:barclays-jetblue-premier:priority-pass-and-bluehouse-lounge-access',
        parentCatalogKey: 'card:barclays-jetblue-premier',
        description: 'Priority Pass Select Membership & JetBlue BlueHouse Lounge Access (JFK, BOS)',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:robinhood-platinum',
    issuerSourceUrl: 'https://robinhood.com/us/en/creditcard/platinum/',
    lastVerifiedAt: '2026-12-06',
    name: 'Robinhood Platinum Card',
    issuer: 'Robinhood',
    annualFee: 695,
    imageUrl: '/images/cards/robinhood-platinum.webp',
    benefits: [
      {
        catalogKey: 'benefit:robinhood-platinum:150-semi-annual-flights-credit-jan-jun',
        parentCatalogKey: 'card:robinhood-platinum',
        description: '$150 Semi-Annual Flights Credit (Jan-Jun; direct airline or Robinhood Travel Portal)',
        category: 'Travel',
        maxAmount: 150,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:robinhood-platinum:150-semi-annual-flights-credit-jul-dec',
        parentCatalogKey: 'card:robinhood-platinum',
        description: '$150 Semi-Annual Flights Credit (Jul-Dec; direct airline or Robinhood Travel Portal)',
        category: 'Travel',
        maxAmount: 150,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:robinhood-platinum:250-semi-annual-hotel-credit-jan-jun',
        parentCatalogKey: 'card:robinhood-platinum',
        description: '$250 Semi-Annual Hotel Credit (Jan-Jun; prepaid 2+ night Robinhood Travel Portal stay)',
        category: 'Travel',
        maxAmount: 250,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:robinhood-platinum:250-semi-annual-hotel-credit-jul-dec',
        parentCatalogKey: 'card:robinhood-platinum',
        description: '$250 Semi-Annual Hotel Credit (Jul-Dec; prepaid 2+ night Robinhood Travel Portal stay)',
        category: 'Travel',
        maxAmount: 250,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 7,
        fixedCycleDurationMonths: 6,
      },
      {
        catalogKey: 'benefit:robinhood-platinum:20-monthly-dining-credit',
        parentCatalogKey: 'card:robinhood-platinum',
        description: '$20 Monthly Dining Credit ($30 in January; $250/year at participating restaurants)',
        category: 'Dining',
        maxAmount: 20,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:robinhood-platinum:10-monthly-doordash-credit',
        parentCatalogKey: 'card:robinhood-platinum',
        description: '$10 Monthly DoorDash Promo Credit ($120/year; DashPass included)',
        category: 'Food Delivery',
        maxAmount: 10,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:robinhood-platinum:20-monthly-waymo-ride-credit',
        parentCatalogKey: 'card:robinhood-platinum',
        description: '$20 Monthly Waymo Autonomous Ride Credit ($30 in December; $250/year)',
        category: 'Transportation',
        maxAmount: 20,
        frequency: 'MONTHLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
      },
      {
        catalogKey: 'benefit:robinhood-platinum:365-annual-function-health-credit',
        parentCatalogKey: 'card:robinhood-platinum',
        description: '$365 Annual Function Health Membership Credit',
        category: 'Fitness',
        maxAmount: 365,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:robinhood-platinum:239-annual-whoop-peak-credit',
        parentCatalogKey: 'card:robinhood-platinum',
        description: '$239 Annual WHOOP Peak Membership & Hardware Credit',
        category: 'Fitness',
        maxAmount: 239,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:robinhood-platinum:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:robinhood-platinum',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
      {
        catalogKey: 'benefit:robinhood-platinum:priority-pass-gold-dashpass-one-medical-memberships',
        parentCatalogKey: 'card:robinhood-platinum',
        description: 'Priority Pass Select (cardholder), Robinhood Gold, DashPass & Amazon One Medical Memberships',
        category: 'Travel',
        maxAmount: 0,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:penfed-pathfinder',
    issuerSourceUrl: 'https://www.penfed.org/credit-cards/pathfinder-rewards-visa',
    lastVerifiedAt: '2026-12-14',
    name: 'PenFed Pathfinder® Rewards Visa Signature® Card',
    issuer: 'PenFed',
    annualFee: 95,
    imageUrl: '/images/cards/penfed-pathfinder.webp',
    benefits: [
      {
        catalogKey: 'benefit:penfed-pathfinder:100-annual-domestic-air-ancillary-credit',
        parentCatalogKey: 'card:penfed-pathfinder',
        description: '$100 Annual Domestic Air Ancillary Travel Statement Credit (baggage, seat fees, inflight)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CALENDAR_FIXED',
        fixedCycleStartMonth: 1,
        fixedCycleDurationMonths: 12,
      },
      {
        catalogKey: 'benefit:penfed-pathfinder:120-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:penfed-pathfinder',
        description: '$120 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  // Tier 1 non-Amex additions (16 cards)
  {
    catalogKey: 'card:wf-premier-autograph',
    issuerSourceUrl: 'https://creditcards.wellsfargo.com/premier-autograph-visa-infinite-credit-card/',
    lastVerifiedAt: '2026-12-21',
    name: 'Wells Fargo Premier Autograph',
    issuer: 'Wells Fargo',
    annualFee: 95,
    imageUrl: null,
    benefits: [
      {
        catalogKey: 'benefit:wf-premier-autograph:50-annual-airline-statement-credit',
        parentCatalogKey: 'card:wf-premier-autograph',
        ...autographAirlineCredit,
        category: 'Travel',
        maxAmount: 50,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
      {
        catalogKey: 'benefit:wf-premier-autograph:120-trusted-traveler-credit',
        parentCatalogKey: 'card:wf-premier-autograph',
        issuerSourceUrl: 'https://www.wellsfargo.com/credit-cards/documents/premier-autograph-visa-infinite-benefits/',
        lastVerifiedAt: '2026-12-21',
        description: 'Up to $120 Trusted Traveler Credit (first eligible application or renewal, including Global Entry or TSA PreCheck, every 4 years)',
        category: 'Travel',
        maxAmount: 120,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:freedom-unlimited',
    issuerSourceUrl: 'https://creditcards.chase.com/cash-back-credit-cards/freedom/unlimited',
    lastVerifiedAt: '2026-12-15',
    name: 'Chase Freedom Unlimited',
    issuer: 'Chase',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:ink-business-cash',
    issuerSourceUrl: 'https://creditcards.chase.com/business-credit-cards/ink/cash',
    lastVerifiedAt: '2026-12-15',
    name: 'Chase Ink Business Cash',
    issuer: 'Chase',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:ink-business-unlimited',
    issuerSourceUrl: 'https://creditcards.chase.com/business-credit-cards/ink/unlimited',
    lastVerifiedAt: '2026-12-15',
    name: 'Chase Ink Business Unlimited',
    issuer: 'Chase',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:prime-visa',
    issuerSourceUrl: 'https://creditcards.chase.com/cash-back-credit-cards/amazon-prime-rewards',
    lastVerifiedAt: '2026-12-15',
    name: 'Prime Visa',
    issuer: 'Chase',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:citi-double-cash',
    issuerSourceUrl: 'https://www.citi.com/credit-cards/citi-double-cash-credit-card',
    lastVerifiedAt: '2026-12-15',
    name: 'Citi Double Cash Card',
    issuer: 'Citi',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:capital-one-savor',
    issuerSourceUrl: 'https://www.capitalone.com/credit-cards/savor/',
    lastVerifiedAt: '2026-12-15',
    name: 'Capital One Savor Cash Rewards Credit Card',
    issuer: 'Capital One',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:wf-active-cash',
    issuerSourceUrl: 'https://creditcards.wellsfargo.com/active-cash-credit-card/',
    lastVerifiedAt: '2026-12-15',
    name: 'Wells Fargo Active Cash Card',
    issuer: 'Wells Fargo',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:wf-autograph',
    issuerSourceUrl: 'https://creditcards.wellsfargo.com/autograph-visa-credit-card/',
    lastVerifiedAt: '2026-12-15',
    name: 'Wells Fargo Autograph Card',
    issuer: 'Wells Fargo',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:bofa-customized-cash-rewards',
    issuerSourceUrl: 'https://www.bankofamerica.com/credit-cards/products/cash-back-credit-card/',
    lastVerifiedAt: '2026-12-15',
    name: 'Bank of America Customized Cash Rewards Credit Card',
    issuer: 'Bank of America',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:bofa-unlimited-cash-rewards',
    issuerSourceUrl: 'https://www.bankofamerica.com/credit-cards/products/unlimited-cash-back-credit-card/',
    lastVerifiedAt: '2026-12-15',
    name: 'Bank of America Unlimited Cash Rewards Credit Card',
    issuer: 'Bank of America',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:usbank-cash-plus',
    issuerSourceUrl: 'https://www.usbank.com/credit-cards/cash-plus-visa-signature-credit-card.html',
    lastVerifiedAt: '2026-12-15',
    name: 'U.S. Bank Cash+ Visa Signature Card',
    issuer: 'U.S. Bank',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:usbank-altitude-go',
    issuerSourceUrl: 'https://www.usbank.com/credit-cards/altitude-go-visa-signature-credit-card.html',
    lastVerifiedAt: '2026-12-15',
    name: 'U.S. Bank Altitude Go Visa Signature Card',
    issuer: 'U.S. Bank',
    annualFee: 0,
    imageUrl: null,
    benefits: [
      {
        catalogKey: 'benefit:usbank-altitude-go:15-annual-streaming-service-credit',
        parentCatalogKey: 'card:usbank-altitude-go',
        description: '$15 Annual Streaming Service Credit (after 11 consecutive months of eligible streaming purchases)',
        category: 'Entertainment',
        maxAmount: 15,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
      },
    ],
  },
  {
    catalogKey: 'card:robinhood-gold',
    issuerSourceUrl: 'https://robinhood.com/creditcard/',
    lastVerifiedAt: '2026-12-15',
    name: 'Robinhood Gold Card',
    issuer: 'Robinhood',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:fidelity-rewards-visa',
    issuerSourceUrl: 'https://www.fidelity.com/spend-save/visa-signature-card',
    lastVerifiedAt: '2026-12-15',
    name: 'Fidelity Rewards Visa Signature Credit Card',
    issuer: 'Fidelity',
    annualFee: 0,
    imageUrl: null,
    benefits: [
      {
        catalogKey: 'benefit:fidelity-rewards-visa:100-global-entry-or-tsa-precheck-credit-every-4-years',
        parentCatalogKey: 'card:fidelity-rewards-visa',
        description: '$100 Global Entry or TSA PreCheck Credit (every 4 years)',
        category: 'Travel',
        maxAmount: 100,
        frequency: 'YEARLY',
        percentage: 0,
        cycleAlignment: 'CARD_ANNIVERSARY',
        fixedCycleDurationMonths: 48,
      },
    ],
  },
  {
    catalogKey: 'card:apple-card',
    issuerSourceUrl: 'https://www.apple.com/apple-card/',
    lastVerifiedAt: '2026-12-15',
    name: 'Apple Card',
    issuer: 'Apple',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  // Tier 2 non-Amex additions (12 cards: 5 downgrade placeholders + 7 high-earn cards)
  {
    catalogKey: 'card:chase-freedom-og',
    lastVerifiedAt: '2026-12-15',
    closedToNewApplicants: 'Discontinued for new applications; available only via product change from eligible Chase Ultimate Rewards cards.',
    name: 'Chase Freedom (Original Visa)',
    issuer: 'Chase',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:united-gateway',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/united/united-gateway',
    lastVerifiedAt: '2026-12-15',
    name: 'Chase United Gateway Card',
    issuer: 'Chase',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:marriott-bold',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/marriott-bonvoy/bold',
    lastVerifiedAt: '2026-12-15',
    name: 'Marriott Bonvoy Bold Credit Card',
    issuer: 'Chase',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:ihg-traveler',
    issuerSourceUrl: 'https://creditcards.chase.com/travel-credit-cards/ihg-rewards-club/traveler',
    lastVerifiedAt: '2026-12-15',
    name: 'IHG One Rewards Traveler Credit Card',
    issuer: 'Chase',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:capital-one-venture-one',
    issuerSourceUrl: 'https://www.capitalone.com/credit-cards/ventureone/',
    lastVerifiedAt: '2026-12-15',
    name: 'Capital One VentureOne Rewards',
    issuer: 'Capital One',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:capital-one-quicksilver',
    issuerSourceUrl: 'https://www.capitalone.com/credit-cards/quicksilver/',
    lastVerifiedAt: '2026-12-15',
    name: 'Capital One Quicksilver Cash Rewards Credit Card',
    issuer: 'Capital One',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:bofa-travel-rewards',
    issuerSourceUrl: 'https://www.bankofamerica.com/credit-cards/products/travel-rewards-credit-card/',
    lastVerifiedAt: '2026-12-15',
    name: 'Bank of America Travel Rewards Credit Card',
    issuer: 'Bank of America',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:aaa-daily-advantage',
    issuerSourceUrl: 'https://northeast.aaa.com/financial/more-products/aaa-visa-credit-card.html',
    lastVerifiedAt: '2026-12-29',
    name: 'AAA Daily Advantage Visa Signature Credit Card',
    issuer: 'AAA',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:paypal-cashback-mastercard',
    issuerSourceUrl: 'https://www.paypal.com/us/digital-wallet/manage-money/paypal-cashback-mastercard',
    lastVerifiedAt: '2026-12-15',
    name: 'PayPal Cashback Mastercard',
    issuer: 'PayPal',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:wf-attune',
    issuerSourceUrl: 'https://creditcards.wellsfargo.com/attune-credit-card/',
    lastVerifiedAt: '2026-12-15',
    name: 'Wells Fargo Attune Card',
    issuer: 'Wells Fargo',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:sofi-unlimited-2',
    issuerSourceUrl: 'https://www.sofi.com/card/terms?cardType=c',
    lastVerifiedAt: '2026-12-21',
    name: 'SoFi Unlimited 2% Credit Card',
    issuer: 'SoFi',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
  {
    catalogKey: 'card:usbank-smartly-visa',
    issuerSourceUrl: 'https://www.usbank.com/credit-cards/bank-smartly-visa-signature-credit-card.html',
    lastVerifiedAt: '2026-12-15',
    name: 'U.S. Bank Smartly Visa Signature Card',
    issuer: 'U.S. Bank',
    annualFee: 0,
    imageUrl: null,
    benefits: [],
  },
] as const satisfies readonly StaticPredefinedCard[];

/**
 * Historical registry of retired and cycle-migrated benefits. Preserved outside
 * `predefinedCardsData` so YTD ROI calculations and historical ledger lookups
 * retain claimed dollar values and metadata without triggering expired-offer errors.
 */
export const retiredBenefitsData = [
  // Cycle-alignment & frequency transitions (12 entries -> CATALOG_TRANSITION_MAP)
  {
    catalogKey: 'benefit:csr:250-the-edit-credit-up-to-2-prepaid-bookings-annually',
    parentCatalogKey: 'card:csr',
    cardCatalogKey: 'card:csr',
    retiredAt: '2026-12-06',
    replacedByCatalogKey: 'benefit:csr:250-the-edit-credit-up-to-2-prepaid-bookings:calendar-year',
    retirementReason: 'Migrated from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec).',
    description: '$250 The Edit Credit (up to 2 prepaid bookings annually)',
    category: 'Travel',
    maxAmount: 250,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
    occurrencesInCycle: 2,
  },
  {
    catalogKey: 'benefit:ritz-carlton:300-annual-travel-credit',
    parentCatalogKey: 'card:ritz-carlton',
    cardCatalogKey: 'card:ritz-carlton',
    retiredAt: '2026-12-06',
    replacedByCatalogKey: 'benefit:ritz-carlton:300-annual-travel-credit:calendar-year',
    retirementReason: 'Migrated from default CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec).',
    description: '$300 Annual Travel Credit',
    category: 'Travel',
    maxAmount: 300,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:american-express-business-platinum-card:hilton:card-anniversary-quarter',
    parentCatalogKey: 'card:american-express-business-platinum-card',
    cardCatalogKey: 'card:american-express-business-platinum-card',
    productKey: 'american-express-business-platinum-card',
    creditFamilyKey: 'american-express-business-platinum-card:hilton',
    periodKey: 'card-anniversary-quarter',
    retiredAt: '2026-12-06',
    replacedByCatalogKey: 'benefit:american-express-business-platinum-card:hilton:calendar-quarter',
    retirementReason: 'Migrated from CARD_ANNIVERSARY to CALENDAR_FIXED (calendar quarters).',
    description: '$50 Quarterly Hilton Credit (Hilton properties)',
    category: 'Travel',
    maxAmount: 50,
    frequency: 'QUARTERLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
    occurrencesInCycle: 1,
  },
  {
    catalogKey: 'benefit:hilton-honors-american-express-business-card:hilton:card-anniversary-quarter',
    parentCatalogKey: 'card:hilton-honors-american-express-business-card',
    cardCatalogKey: 'card:hilton-honors-american-express-business-card',
    productKey: 'hilton-honors-american-express-business-card',
    creditFamilyKey: 'hilton-honors-american-express-business-card:hilton',
    periodKey: 'card-anniversary-quarter',
    retiredAt: '2026-12-06',
    replacedByCatalogKey: 'benefit:hilton-honors-american-express-business-card:hilton:calendar-quarter',
    retirementReason: 'Migrated from CARD_ANNIVERSARY to CALENDAR_FIXED (calendar quarters).',
    description: '$60 Quarterly Hilton Credit ($240 annual)',
    category: 'Travel',
    maxAmount: 60,
    frequency: 'QUARTERLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:delta-skymiles-gold-american-express-card:delta-stays:card-anniversary-year',
    parentCatalogKey: 'card:delta-skymiles-gold-american-express-card',
    cardCatalogKey: 'card:delta-skymiles-gold-american-express-card',
    productKey: 'delta-skymiles-gold-american-express-card',
    creditFamilyKey: 'delta-skymiles-gold-american-express-card:delta-stays',
    periodKey: 'card-anniversary-year',
    retiredAt: '2026-12-06',
    replacedByCatalogKey: 'benefit:delta-skymiles-gold-american-express-card:delta-stays:calendar-year',
    retirementReason: 'Migrated from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec).',
    description: '$100 Delta Stays Credit',
    category: 'Travel',
    maxAmount: 100,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:delta-skymiles-gold-american-express-card:delta-flight:card-anniversary-year',
    parentCatalogKey: 'card:delta-skymiles-gold-american-express-card',
    cardCatalogKey: 'card:delta-skymiles-gold-american-express-card',
    productKey: 'delta-skymiles-gold-american-express-card',
    creditFamilyKey: 'delta-skymiles-gold-american-express-card:delta-flight',
    periodKey: 'card-anniversary-year',
    retiredAt: '2026-12-06',
    replacedByCatalogKey: 'benefit:delta-skymiles-gold-american-express-card:delta-flight:calendar-year',
    retirementReason: 'Migrated from CARD_ANNIVERSARY to CALENDAR_FIXED (calendar-year $10k spend threshold).',
    description: '$200 Delta Flight Credit (after $10k spend)',
    category: 'Travel',
    maxAmount: 200,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:delta-skymiles-platinum-american-express-card:delta-stays:card-anniversary-year',
    parentCatalogKey: 'card:delta-skymiles-platinum-american-express-card',
    cardCatalogKey: 'card:delta-skymiles-platinum-american-express-card',
    productKey: 'delta-skymiles-platinum-american-express-card',
    creditFamilyKey: 'delta-skymiles-platinum-american-express-card:delta-stays',
    periodKey: 'card-anniversary-year',
    retiredAt: '2026-12-06',
    replacedByCatalogKey: 'benefit:delta-skymiles-platinum-american-express-card:delta-stays:calendar-year',
    retirementReason: 'Migrated from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec).',
    description: '$150 Delta Stays Credit',
    category: 'Travel',
    maxAmount: 150,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:delta-skymiles-reserve-american-express-card:delta-stays:card-anniversary-year',
    parentCatalogKey: 'card:delta-skymiles-reserve-american-express-card',
    cardCatalogKey: 'card:delta-skymiles-reserve-american-express-card',
    productKey: 'delta-skymiles-reserve-american-express-card',
    creditFamilyKey: 'delta-skymiles-reserve-american-express-card:delta-stays',
    periodKey: 'card-anniversary-year',
    retiredAt: '2026-12-06',
    replacedByCatalogKey: 'benefit:delta-skymiles-reserve-american-express-card:delta-stays:calendar-year',
    retirementReason: 'Migrated from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec).',
    description: '$200 Delta Stays Credit',
    category: 'Travel',
    maxAmount: 200,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:marriott-bonvoy-business-american-express-card:elite-night-credits:card-anniversary-year',
    parentCatalogKey: 'card:marriott-bonvoy-business-american-express-card',
    cardCatalogKey: 'card:marriott-bonvoy-business-american-express-card',
    productKey: 'marriott-bonvoy-business-american-express-card',
    creditFamilyKey: 'marriott-bonvoy-business-american-express-card:elite-night-credits',
    periodKey: 'card-anniversary-year',
    retiredAt: '2026-12-06',
    replacedByCatalogKey: 'benefit:marriott-bonvoy-business-american-express-card:elite-night-credits:calendar-year',
    retirementReason: 'Migrated from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec).',
    description: '15 Elite Night Credits towards Marriott Bonvoy Elite status',
    category: 'Travel',
    maxAmount: 0,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:united-business:100-united-travel-credit',
    parentCatalogKey: 'card:united-business',
    cardCatalogKey: 'card:united-business',
    retiredAt: '2026-12-06',
    replacedByCatalogKey: 'benefit:united-business:125-united-travelbank-credit:calendar-year',
    retirementReason: 'Refreshed from $100 CARD_ANNIVERSARY travel credit to $125 CALENDAR_FIXED TravelBank credit (Jan-Dec).',
    description: '$100 United travel credit',
    category: 'Travel',
    maxAmount: 100,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:hsbc-elite:400-annual-travel-credit-hsbc-travel-bookings',
    parentCatalogKey: 'card:hsbc-elite',
    cardCatalogKey: 'card:hsbc-elite',
    retiredAt: '2026-12-06',
    replacedByCatalogKey: 'benefit:hsbc-elite:400-annual-travel-credit-hsbc-travel-bookings:calendar-year',
    retirementReason: 'Migrated from default CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec).',
    description: '$400 Annual Travel Credit (HSBC Travel bookings)',
    category: 'Travel',
    maxAmount: 400,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:atmos-summit:8-alaska-lounge-passes-annual',
    parentCatalogKey: 'card:atmos-summit',
    cardCatalogKey: 'card:atmos-summit',
    retiredAt: '2026-12-06',
    replacedByCatalogKey: 'benefit:atmos-summit:2-alaska-lounge-passes-quarterly:calendar-quarter',
    retirementReason: 'Frequency and cycle alignment changed from YEARLY (CARD_ANNIVERSARY) to QUARTERLY (CALENDAR_FIXED, 2 passes per quarter).',
    description: '8 Alaska Lounge Passes (Annual)',
    category: 'Travel',
    maxAmount: 0,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },

  // Discontinued / expired benefits preserved for historical YTD ROI lookups
  {
    catalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h1',
    parentCatalogKey: 'card:american-express-platinum-card',
    cardCatalogKey: 'card:american-express-platinum-card',
    productKey: 'american-express-platinum-card',
    creditFamilyKey: 'american-express-platinum-card:saks',
    periodKey: 'calendar-half-h1',
    sunsetAfter: '2026-06-30',
    retiredAt: '2026-07-01',
    retirementReason: 'Amex discontinued Shop Saks with Platinum effective 2026-07-01.',
    description: '$50 Saks Fifth Avenue Credit (Jan-Jun)',
    category: 'Shopping',
    maxAmount: 50,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CALENDAR_FIXED',
    fixedCycleStartMonth: 1,
    fixedCycleDurationMonths: 6,
  },
  {
    catalogKey: 'benefit:american-express-platinum-card:saks:calendar-half-h2',
    parentCatalogKey: 'card:american-express-platinum-card',
    cardCatalogKey: 'card:american-express-platinum-card',
    productKey: 'american-express-platinum-card',
    creditFamilyKey: 'american-express-platinum-card:saks',
    periodKey: 'calendar-half-h2',
    sunsetAfter: '2026-06-30',
    retiredAt: '2026-07-01',
    retirementReason: 'Amex discontinued Shop Saks with Platinum effective 2026-07-01 before H2 opened.',
    description: '$50 Saks Fifth Avenue Credit (Jul-Dec)',
    category: 'Shopping',
    maxAmount: 50,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CALENDAR_FIXED',
    fixedCycleStartMonth: 7,
    fixedCycleDurationMonths: 6,
  },
  {
    catalogKey: 'benefit:southwest-plus:two-earlybird-check-in-credits-per-year',
    parentCatalogKey: 'card:southwest-plus',
    cardCatalogKey: 'card:southwest-plus',
    sunsetAfter: '2025-12-31',
    retiredAt: '2026-01-01',
    retirementReason: 'Discontinued after 2025-12-31 in Southwest assigned-seating overhaul.',
    description: 'Two EarlyBird Check-In credits per year',
    category: 'Travel',
    maxAmount: 50,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:southwest-premier:2-earlybird-check-in-credits-per-year',
    parentCatalogKey: 'card:southwest-premier',
    cardCatalogKey: 'card:southwest-premier',
    sunsetAfter: '2025-12-31',
    retiredAt: '2026-01-01',
    retirementReason: 'Discontinued after 2025-12-31 in Southwest assigned-seating overhaul.',
    description: '2 EarlyBird Check-In credits per year',
    category: 'Travel',
    maxAmount: 50,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:southwest-priority:75-southwest-annual-travel-credit',
    parentCatalogKey: 'card:southwest-priority',
    cardCatalogKey: 'card:southwest-priority',
    sunsetAfter: '2025-12-31',
    retiredAt: '2026-01-01',
    retirementReason: 'Discontinued after 2025-12-31 in Southwest assigned-seating overhaul.',
    description: '$75 Southwest annual travel credit',
    category: 'Travel',
    maxAmount: 75,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:southwest-priority:4-upgraded-boardings-per-year',
    parentCatalogKey: 'card:southwest-priority',
    cardCatalogKey: 'card:southwest-priority',
    sunsetAfter: '2025-12-31',
    retiredAt: '2026-01-01',
    retirementReason: 'Discontinued after 2025-12-31 in Southwest assigned-seating overhaul.',
    description: '4 Upgraded Boardings per year',
    category: 'Travel',
    maxAmount: 120,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:atmos-business:99-companion-fare-annual-plus-taxes-from-23',
    parentCatalogKey: 'card:atmos-business',
    cardCatalogKey: 'card:atmos-business',
    sunsetAfter: '2026-11-17',
    retiredAt: '2026-11-18',
    retirementReason: 'Removed for new $195 Atmos Business accounts opened on/after 2026-11-18 (pre-2026-11-18 $95 accounts grandfathered).',
    description: '$99 Companion Fare (Annual, plus taxes from $23)',
    category: 'Travel',
    maxAmount: 0,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CARD_ANNIVERSARY',
  },
  {
    catalogKey: 'benefit:ihg-premier-business:50-united-travelbank-cash',
    parentCatalogKey: 'card:ihg-premier-business',
    cardCatalogKey: 'card:ihg-premier-business',
    sunsetAfter: '2026-09-30',
    retiredAt: '2026-10-01',
    retirementReason: 'Removed on IHG One Rewards Business Credit Card in the Oct 1, 2026 refresh.',
    description: '$50 Annual United TravelBank Cash ($25 Jan-Jun + $25 Jul-Dec)',
    category: 'Travel',
    maxAmount: 50,
    frequency: 'YEARLY',
    percentage: 0,
    cycleAlignment: 'CALENDAR_FIXED',
    fixedCycleStartMonth: 1,
    fixedCycleDurationMonths: 12,
  },
] as const satisfies readonly RetiredCatalogBenefit[];

export const CATALOG_TRANSITION_MAP = [
  {
    oldCatalogKey: 'benefit:csr:250-the-edit-credit-up-to-2-prepaid-bookings-annually',
    newCatalogKey: 'benefit:csr:250-the-edit-credit-up-to-2-prepaid-bookings:calendar-year',
    cardCatalogKey: 'card:csr',
    reason: 'Cycle alignment changed from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec)',
  },
  {
    oldCatalogKey: 'benefit:ritz-carlton:300-annual-travel-credit',
    newCatalogKey: 'benefit:ritz-carlton:300-annual-travel-credit:calendar-year',
    cardCatalogKey: 'card:ritz-carlton',
    reason: 'Cycle alignment changed from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec)',
  },
  {
    oldCatalogKey: 'benefit:american-express-business-platinum-card:hilton:card-anniversary-quarter',
    newCatalogKey: 'benefit:american-express-business-platinum-card:hilton:calendar-quarter',
    cardCatalogKey: 'card:american-express-business-platinum-card',
    reason: 'Cycle alignment changed from CARD_ANNIVERSARY to CALENDAR_FIXED (calendar quarters)',
  },
  {
    oldCatalogKey: 'benefit:hilton-honors-american-express-business-card:hilton:card-anniversary-quarter',
    newCatalogKey: 'benefit:hilton-honors-american-express-business-card:hilton:calendar-quarter',
    cardCatalogKey: 'card:hilton-honors-american-express-business-card',
    reason: 'Cycle alignment changed from CARD_ANNIVERSARY to CALENDAR_FIXED (calendar quarters)',
  },
  {
    oldCatalogKey: 'benefit:delta-skymiles-gold-american-express-card:delta-stays:card-anniversary-year',
    newCatalogKey: 'benefit:delta-skymiles-gold-american-express-card:delta-stays:calendar-year',
    cardCatalogKey: 'card:delta-skymiles-gold-american-express-card',
    reason: 'Cycle alignment changed from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec)',
  },
  {
    oldCatalogKey: 'benefit:delta-skymiles-gold-american-express-card:delta-flight:card-anniversary-year',
    newCatalogKey: 'benefit:delta-skymiles-gold-american-express-card:delta-flight:calendar-year',
    cardCatalogKey: 'card:delta-skymiles-gold-american-express-card',
    reason: 'Cycle alignment changed from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec spend year)',
  },
  {
    oldCatalogKey: 'benefit:delta-skymiles-platinum-american-express-card:delta-stays:card-anniversary-year',
    newCatalogKey: 'benefit:delta-skymiles-platinum-american-express-card:delta-stays:calendar-year',
    cardCatalogKey: 'card:delta-skymiles-platinum-american-express-card',
    reason: 'Cycle alignment changed from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec)',
  },
  {
    oldCatalogKey: 'benefit:delta-skymiles-reserve-american-express-card:delta-stays:card-anniversary-year',
    newCatalogKey: 'benefit:delta-skymiles-reserve-american-express-card:delta-stays:calendar-year',
    cardCatalogKey: 'card:delta-skymiles-reserve-american-express-card',
    reason: 'Cycle alignment changed from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec)',
  },
  {
    oldCatalogKey: 'benefit:marriott-bonvoy-business-american-express-card:elite-night-credits:card-anniversary-year',
    newCatalogKey: 'benefit:marriott-bonvoy-business-american-express-card:elite-night-credits:calendar-year',
    cardCatalogKey: 'card:marriott-bonvoy-business-american-express-card',
    reason: 'Cycle alignment changed from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec)',
  },
  {
    oldCatalogKey: 'benefit:united-business:100-united-travel-credit',
    newCatalogKey: 'benefit:united-business:125-united-travelbank-credit:calendar-year',
    cardCatalogKey: 'card:united-business',
    reason: 'Refreshed from $100 CARD_ANNIVERSARY travel credit to $125 CALENDAR_FIXED TravelBank credit (Jan-Dec)',
  },
  {
    oldCatalogKey: 'benefit:hsbc-elite:400-annual-travel-credit-hsbc-travel-bookings',
    newCatalogKey: 'benefit:hsbc-elite:400-annual-travel-credit-hsbc-travel-bookings:calendar-year',
    cardCatalogKey: 'card:hsbc-elite',
    reason: 'Cycle alignment changed from CARD_ANNIVERSARY to CALENDAR_FIXED (Jan-Dec)',
  },
  {
    oldCatalogKey: 'benefit:atmos-summit:8-alaska-lounge-passes-annual',
    newCatalogKey: 'benefit:atmos-summit:2-alaska-lounge-passes-quarterly:calendar-quarter',
    cardCatalogKey: 'card:atmos-summit',
    reason: 'Frequency and cycle alignment changed from YEARLY (CARD_ANNIVERSARY) to QUARTERLY (CALENDAR_FIXED, 2 passes per quarter)',
  },
] as const satisfies readonly CatalogTransitionEntry[];

export const benefitUsageWays = [
    {
      title: 'How to Use Airline Fee Credits',
      slug: 'airline-fee-credits',
      description: 'Maximize your airline fee reimbursements and get the most value from your travel credits',
      category: 'Travel',
      content: `## Getting Reimbursed

Airline fee credits are designed to offset incidental charges when flying. To ensure you get reimbursed:

1. **Purchase eligible items directly from the airline** - Book on the airline's website or app, not through third-party sites
2. **Use the credit card linked to this benefit** - Make sure you're using the correct card for the purchase
3. **Credits post within 1-2 billing cycles** - Be patient, reimbursements aren't instant

## What Qualifies

Most issuers cover these airline fees:
- ✈️ Checked bag fees
- 💺 Seat selection and upgrades
- 🍽️ In-flight food and beverage purchases
- 🔄 Change and cancellation fees
- 📞 Phone booking fees
- 🎒 Carry-on bag fees (budget airlines)

## What Doesn't Qualify

Be aware these typically don't count:
- ❌ Actual ticket purchases (except cards with explicit flight credits like Hilton Aspire or Wells Fargo Autograph Journey)
- ❌ Bookings through third-party sites (Expedia, Kayak, etc.)
- ❌ Gift cards (some issuers restrict this)
- ❌ Travel packages or vacation bundles

## Watch Outs

Refund-based airline workarounds and travel-bank style methods can change quickly and may be clawed back. The dependable workflow is to use the credit for real eligible incidental fees on the selected airline and keep receipts until the credit posts.

## Community Data Points

Community playbooks change by airline and calendar year:

- **United TravelBank** had strong 2025 and early-2026 data points for Amex airline-fee credits, usually in $50 or $100 chunks after selecting United. By mid-2026, community discussion labeled the Amex Platinum TravelBank path as likely dead, so verify current reports before testing.
- **Southwest low-fare/change methods** are discussed as a fallback for some Amex airline-fee credits: keep each incremental airline charge below the apparent reimbursement threshold, then track the resulting refund or travel credit expiration carefully.
- **Hilton Aspire $50/qtr flight credit** covers direct airfare on any airline (or Amex Travel) and does not require an annual airline selection.
- **Ritz-Carlton $300 calendar-year credit** requires calling or messaging Chase after incidental charges post; it is not automatic.
- **Citi / AAdvantage inflight credits** ($100/yr on Executive, Globe, and starting Jan 24, 2027 on Platinum Select & Business) apply to eligible American Airlines onboard food, drinks, and Wi-Fi.

## If You Test an Advanced Path

1. Confirm the selected airline or card-specific airline rule first.
2. Use a small test transaction early in the period.
3. Wait for the benefit meter or statement credit before scaling.
4. Track any resulting airline credit expiration separately.
5. Avoid asking customer service to bless a workaround; it can draw manual review.

## Pro Tips

- Check your specific issuer's terms for the detailed list
- Some cards require you to select a preferred airline at the start of the year
- Credits usually don't roll over to the next year
- Set calendar reminders before expiration`,
      tips: [
        'Book directly on airline website, not through OTAs like Expedia',
        'Check whether your card requires pre-selecting one airline (Amex Platinum) or works on any airline (Aspire, BofA)',
        'Ritz-Carlton $300 calendar-year incidental credit requires calling or messaging Chase after posting',
        'Credits typically post within 1-2 statements, not immediately'
      ]
    },
    {
      title: 'How to Use Uber, Lyft, and Rideshare Credits',
      slug: 'rideshare-credits',
      description: 'Redeem your monthly ride-sharing credits and get free transportation',
      category: 'Transportation',
      content: `## Activation Steps

Getting your Uber/Lyft credits is straightforward:

1. **Link your credit card** - Add the card to your Uber or Lyft app payment methods
2. **Credits auto-apply or reimburse on statement** - Check whether your card issues app wallet cash (Amex Gold/Plat Uber Cash) or reimburses rideshare charges (Delta, United, Chase, Citi, HSBC, Robinhood Waymo)
3. **Must use within the month** - Credits typically don't roll over month-to-month

## Uber Cash Details

For Amex Gold and Platinum cards offering Uber Cash:
- 💵 Credits deposit on the 1st of each month (after adding the card to your Uber account)
- 🍔 Can be used for Uber Eats food delivery too
- 🚗 Split payment if ride exceeds credit amount
- 📅 Expires at month-end - use it or lose it

## Lyft & Card-Specific Rules

- **Chase Sapphire Reserve & Business:** $10/mo Lyft credit (through 9/30/2027)
- **Citi / AAdvantage Executive:** $15/mo Lyft credit **after completing 3 eligible rides** in that calendar month
- **HSBC Elite:** $10/mo automatic rideshare/taxi credit (MCC 4121) plus $5/mo World Elite Lyft credit after 3 rides (through 1/31/2027)
- **United Explorer / Quest / Business / Club / Club Business:** Require annual enrollment and step up in December ($12 Dec on Quest/Business, $18 Dec on Club/Club Business)

## Delta and United Rideshare Caveats

Some cards reimburse rideshare charges directly rather than issuing Uber Cash:

- Delta Gold/Platinum/Reserve rideshare credits require Amex enrollment and can take up to 24 hours after enrollment to activate (Delta Gold activates after first card renewal).
- Lyft balance reloads have had positive data points, but minimum reloads can exceed small monthly caps.
- Food orders do not count as rideshare reimbursements on rideshare-only statement credits.

## Common Issues

- ⚠️ Credits don't stack month-to-month
- ⚠️ Check minimum ride counts (3-ride threshold on Citi AA Executive and World Elite Lyft)
- ⚠️ Complete the ride before month-end so the charge posts in time`,
      tips: [
        'Set a reminder to use monthly rideshare credits before month-end',
        'Amex Uber Cash works for both rides AND Uber Eats; Delta/United/Citi credits require rideshare charges',
        'Enroll Delta and United rideshare benefits before taking rides',
        'Citi AA Executive $15 Lyft credit requires 3 completed rides in the calendar month'
      ]
    },
    {
      title: 'How to Use Hotel Credits',
      slug: 'hotel-credits',
      description: 'General fallback for hotel credits that do not fit a more specific guide',
      category: 'Travel',
      content: `## First Identify the Credit Type

Hotel credits are not interchangeable. Before booking, confirm whether your benefit is tied to:

- A bank travel portal
- A named hotel collection such as FHR, THC, The Edit, or Renowned Hotels
- A hotel brand such as Hilton, Hyatt, or Marriott
- A stay length requirement, prepaid requirement, or semi-annual window

## Brand-Specific Highlights

- **World of Hyatt Business:** $50 statement credit up to 2x per anniversary year ($100 total) on $50+ direct Hyatt spend
- **Ritz-Carlton:** $100 hotel credit per qualifying 2+ night paid stay at The Ritz-Carlton or St. Regis (booked at eligible special rate)
- **Aspire Waldorf / Conrad Credit:** $100 on-property credit per qualifying 2+ night Aspire-rate stay

## Practical Workflow

1. Open the card issuer's benefit terms for the specific credit.
2. Book through the required channel, not a third-party OTA.
3. Pay with the card that carries the benefit.
4. Keep the confirmation, hotel folio, and statement credit record.
5. Leave enough time before the benefit window ends for the credit to post.

## Common Mistakes

- Booking through an ineligible OTA when direct or special-rate booking is required
- Assuming a brand credit works at every related property
- Forgetting a two-night or prepaid requirement
- Waiting until the last few days of the cycle`,
      tips: [
        'Hotel credits need program-specific handling',
        'Confirm portal, prepaid, stay-length, and date-window requirements',
        'World of Hyatt Business grants two $50 Hyatt credits per anniversary year on $50+ stays',
        'Keep the hotel folio until the statement credit is final'
      ]
    },
    {
      title: 'How to Use Amex FHR, THC, and Lodging Credits',
      slug: 'amex-fhr-thc-hotel-credit',
      description: 'Use Amex Platinum and Business Platinum semi-annual Lodging Credits on FHR, THC, and Airbnb Luxe bookings',
      category: 'Travel',
      content: `## What This Credit Is For

This guide applies to Amex Platinum, Schwab Platinum, and Business Platinum **$300 semi-annual Lodging Credits** ($600/yr: Jan-Jun and Jul-Dec) for prepaid Amex Travel bookings at Fine Hotels + Resorts (FHR), The Hotel Collection (THC), and Airbnb Luxe.

## Important 2027 Rule Change

- **Through 12/31/2026:** THC and Airbnb Luxe require a **2-night minimum stay**, while FHR qualifies on 1+ night prepaid stays.
- **Effective 01/01/2027:** FHR bookings will also require a **minimum 2-night stay** to trigger the $300 semi-annual credit.

## Booking Steps

1. Sign into Amex Travel with the eligible Platinum account.
2. Filter for Fine Hotels + Resorts, The Hotel Collection, or Airbnb Luxe.
3. Confirm minimum-night terms (2+ nights for THC/Airbnb Luxe now, and all FHR stays starting Jan 1, 2027).
4. Choose a **prepaid / Pay Now** rate (Pay at Hotel rates do not trigger the credit).
5. Pay with the eligible Amex card and save both confirmation and hotel folio.

## Avoid

- Booking a non-FHR/THC hotel on Amex Travel and expecting the credit
- Selecting "Pay at Hotel" instead of prepaid
- Waiting until late June or late December when charges may post in the next half`,
      tips: [
        'Use Amex Travel prepaid (Pay Now) for FHR, THC, or Airbnb Luxe',
        'Starting Jan 1, 2027, FHR bookings require a 2-night minimum stay (matching THC and Airbnb Luxe)',
        'Track Jan-Jun and Jul-Dec $300 windows separately',
        'Keep the Amex Travel confirmation and final hotel folio'
      ],
      upcomingChanges: [
        {
          effectiveOn: '2027-01-01',
          summary: 'Fine Hotels + Resorts joins THC and Airbnb Luxe in requiring a 2-night minimum prepaid stay for the $300 semi-annual Lodging Credit.',
          content: `## What This Credit Is For

This guide applies to Amex Platinum, Schwab Platinum, and Business Platinum **$300 semi-annual Lodging Credits** ($600/yr: Jan-Jun and Jul-Dec) for prepaid Amex Travel bookings at Fine Hotels + Resorts (FHR), The Hotel Collection (THC), and Airbnb Luxe.

## Minimum Stay Rule (Effective 01/01/2027)

- **Fine Hotels + Resorts (FHR), The Hotel Collection (THC), and Airbnb Luxe** all require a **minimum 2-night prepaid stay** to trigger the $300 semi-annual Lodging Credit (1-night FHR stays still receive on-property perks like breakfast and late checkout, but do not trigger the $300 statement credit).

## Booking Steps

1. Sign into Amex Travel with the eligible Platinum account.
2. Filter for Fine Hotels + Resorts, The Hotel Collection, or Airbnb Luxe.
3. Confirm the stay is at least **2 consecutive nights** (required across FHR, THC, and Airbnb Luxe).
4. Choose a **prepaid / Pay Now** rate (Pay at Hotel rates do not trigger the credit).
5. Pay with the eligible Amex card and save both confirmation and hotel folio.

## Avoid

- Booking a 1-night FHR stay expecting the $300 statement credit
- Booking a non-FHR/THC hotel on Amex Travel and expecting the credit
- Selecting "Pay at Hotel" instead of prepaid
- Waiting until late June or late December when charges may post in the next half`,
          tips: [
            'Use Amex Travel prepaid (Pay Now) for FHR, THC, or Airbnb Luxe',
            'FHR, THC, and Airbnb Luxe all require a 2-night minimum stay to trigger the $300 semi-annual credit (effective Jan 1, 2027)',
            'Track Jan-Jun and Jul-Dec $300 windows separately',
            'Keep the Amex Travel confirmation and final hotel folio'
          ],
        },
      ],
    },
    {
      title: 'How to Use Chase The Edit Hotel Credits',
      slug: 'chase-the-edit-hotel-credit',
      description: 'Use Chase Sapphire Reserve and Sapphire Reserve for Business hotel credits at The Edit properties',
      category: 'Travel',
      content: `## Where to Book

Book through **Chase Travel** and ensure the property carries **The Edit** badge before checkout. Both personal CSR and Sapphire Reserve for Business reset on the **calendar year (Jan 1 - Dec 31)**.

## Personal vs. Business Terms

- **Chase Sapphire Reserve (Personal):** Up to **$500 per calendar year** (up to two $250 credits on prepaid 2+ night The Edit stays; stays at $500/yr in 2027).
- **Sapphire Reserve for Business:** **$500 per calendar year in 2026** (up to $250 per prepaid 2+ night booking), doubling to **$1,000 per calendar year** (up to four $250 credits) on **January 1, 2027**.

## Booking Steps

1. Open Chase Travel from the eligible Sapphire Reserve account.
2. Select a property badged **The Edit** for at least 2 consecutive nights.
3. Choose a prepaid booking and pay with the eligible card.
4. Note: Through **12/31/2026**, CSR and CSR Business also carry a stackable **$250 Select Chase Travel Hotel Credit** (IHG, Montage, Pendry, Omni, Virgin, Minor, Pan Pacific; prepaid 2+ nights).

## Avoid

- Booking a standard Chase Travel hotel without The Edit branding
- Booking fewer than 2 nights
- Waiting until the final days of December`,
      tips: [
        'Confirm The Edit branding and 2-night minimum prepaid rate before checkout',
        'Personal CSR The Edit resets per calendar year (Jan-Dec) at $500/yr',
        'Sapphire Reserve for Business The Edit doubles from $500 to $1,000 on Jan 1, 2027',
        'Do not forget the separate $250 Select Hotel Credit expiring Dec 31, 2026'
      ],
      upcomingChanges: [
        {
          effectiveOn: '2027-01-01',
          summary: 'Sapphire Reserve for Business The Edit credit doubles to $1,000 and the 2026 $250 Select Chase Travel Hotel Credit ends.',
          content: `## Where to Book

Book through **Chase Travel** and ensure the property carries **The Edit** badge before checkout. Both personal CSR and Sapphire Reserve for Business reset on the **calendar year (Jan 1 - Dec 31)**.

## Personal vs. Business Terms

- **Chase Sapphire Reserve (Personal):** Up to **$500 per calendar year** (up to two $250 credits on prepaid 2+ night The Edit stays).
- **Sapphire Reserve for Business:** Up to **$1,000 per calendar year** (up to four $250 credits on prepaid 2+ night The Edit stays; doubled from $500 on January 1, 2027).

## Booking Steps

1. Open Chase Travel from the eligible Sapphire Reserve account.
2. Select a property badged **The Edit** for at least 2 consecutive nights.
3. Choose a prepaid booking and pay with the eligible card.

## Avoid

- Booking a standard Chase Travel hotel without The Edit branding
- Booking fewer than 2 nights
- Waiting until the final days of December`,
          tips: [
            'Confirm The Edit branding and 2-night minimum prepaid rate before checkout',
            'Personal CSR The Edit resets per calendar year (Jan-Dec) at $500/yr (2x $250)',
            'Sapphire Reserve for Business The Edit resets per calendar year at $1,000/yr (4x $250)',
            'Book prepaid rates early enough to post before Dec 31'
          ],
        },
      ],
    },
    {
      title: 'How to Use Hilton Property and Resort Credits',
      slug: 'hilton-property-credits',
      description: 'Use Hilton quarterly, semi-annual, and resort credits with Hilton properties',
      category: 'Travel',
      content: `## Match the Hilton Credit Type

Hilton credits in the catalog have distinct scope and cycle rules:

- **Hilton Aspire Resort Credit ($200 Jan-Jun + $200 Jul-Dec):** Eligible **Hilton Resorts** only (verify on Hilton's resort directory), plus a separate $100 Waldorf Astoria/Conrad credit on 2+ night Aspire-rate stays.
- **Hilton Surpass ($50/quarter) & Hilton Business ($60/quarter):** Calendar quarters (Jan-Mar, Apr-Jun, Jul-Sep, Oct-Dec) on any direct Hilton property purchase.
- **Amex Business Platinum ($50/quarter):** Calendar quarters (Jan-Mar, Apr-Jun, Jul-Sep, Oct-Dec), requires **Hilton for Business** enrollment; Hilton gift cards are excluded.

## Booking Steps

1. Book directly with Hilton or pay on-property charges (room, dining, spa, parking) with the eligible card.
2. For Aspire resort credits, confirm the property is on Hilton's official Resort list.
3. For quarterly credits, ensure the charge **posts** before quarter-end.

## Avoid

- Assuming every Hilton hotel is an eligible Aspire resort
- Letting a quarterly charge post after March 31, June 30, Sept 30, or Dec 31
- Relying on Hilton gift cards for Business Platinum quarterly credits`,
      tips: [
        'Business Platinum ($50/qtr), Surpass ($50/qtr), and Hilton Business ($60/qtr) all use calendar quarters',
        'Aspire $200 semi-annual credits apply only to official Hilton Resorts',
        'Business Platinum Hilton credit requires Hilton for Business enrollment',
        'Ensure charges post before quarter-end'
      ]
    },
    {
      title: 'How to Use Delta Stays Credits',
      slug: 'delta-stays-credit',
      description: 'Use calendar-year Delta Stays credits through the Delta hotel booking portal',
      category: 'Travel',
      content: `## Where to Book

Book prepaid hotels or vacation rentals through the **Delta Stays** portal (\`travelextras.delta.com\` / Delta.com hotel path). All Delta Gold ($100), Delta Gold Business ($150), Delta Platinum ($150), Delta Platinum Business ($200), Delta Reserve ($200), and Delta Reserve Business ($250) Delta Stays credits reset on the **calendar year (Jan 1 - Dec 31)**.

## Booking Steps

1. Open Delta Stays and sign in or enter your SkyMiles number.
2. Select a **prepaid** hotel rate (pay-at-hotel bookings do not qualify).
3. Pay with the eligible Delta Amex card.
4. Keep the Delta Stays confirmation until the credit posts.

## Avoid

- Booking directly with the hotel instead of Delta Stays
- Choosing a Pay at Property rate
- Confusing Delta Stays with Delta flight or rideshare credits`,
      tips: [
        'All Delta Stays credits reset per calendar year (Jan 1 - Dec 31)',
        'Choose a prepaid rate inside Delta Stays, not Pay at Property',
        'Pay with the specific Delta Amex card carrying the credit',
        'Booking direct with the hotel will not trigger Delta Stays'
      ]
    },
    {
      title: 'How to Use Citi Travel Hotel Benefits',
      slug: 'citi-travel-hotel-benefit',
      description: 'Use Citi annual hotel benefits that require Citi Travel and a qualifying stay',
      category: 'Travel',
      content: `## Core Requirement

Citi hotel benefits apply inside **Citi Travel** (\`cititravel.com\`) on calendar-year resets (Jan 1 - Dec 31):

- **Citi Strata Elite ($300):** Up to $300 off a hotel stay of **2+ nights** via Citi Travel (splittable if unused balance remains).
- **Citi Strata Premier ($100):** Single **$100 instant discount** off one hotel stay of **$500+** (before taxes/fees) via Citi Travel.

## Booking Steps

1. Sign into \`cititravel.com\` with your eligible Citi card account.
2. Confirm minimum nights (2+ nights on Strata Elite) or minimum spend ($500+ excl. taxes on Strata Premier).
3. Pay with the eligible Citi card and verify the discount at checkout.
4. Compare portal pricing against direct hotel rates.

## Avoid

- Booking fewer nights or below the $500 pre-tax minimum
- Booking direct with the hotel`,
      tips: [
        'Use Citi Travel (cititravel.com), not direct hotel checkout',
        'Strata Elite requires 2+ nights; Strata Premier requires a single $500+ stay before taxes/fees',
        'Both reset every calendar year (Jan 1 - Dec 31)',
        'Compare portal rates with direct booking rates first'
      ]
    },
    {
      title: 'How to Use United Hotel and Travel Credits',
      slug: 'united-hotel-travel-credits',
      description: 'Use United TravelBank, Renowned Hotels, United Hotels, JSX, and Avis/Budget credits without mixing up channels',
      category: 'Travel',
      content: `## Identify the United Credit

Post-refresh United and IHG cards split travel perks across specific channels:

- **United TravelBank Cash:**
  - **United Quest:** **$200** annual TravelBank deposit on cardmember anniversary.
  - **United Business:** **$125** TravelBank after **5 United flight purchases of $100+** in a calendar year (Jan-Dec).
  - **United Explorer:** **$100** TravelBank after $10,000 calendar-year spend.
  - **IHG Premier Personal & Premier Select:** **$25 Jan-Jun + $25 Jul-Dec** TravelBank (requires MileagePlus link; **removed** from IHG Business on Oct 1, 2026).
- **Hotel Credits:** United Explorer & United Business offer **$50 United Hotels (2x/yr)**; United Club & Club Business offer **$200 Renowned Hotels & Resorts**; United Quest offers **$150 Renowned Hotels & Resorts**.
- **Avis/Budget TravelBank (\`cars.united.com\`):** Book 1st & 2nd rentals through \`cars.united.com\` ($25x2 on Explorer/Business, $40x2 on Quest, $50x2 on Club/Club Business).
- **JSX Flight Credit:** Direct JSX purchases ($100 Explorer/Business, $150 Quest, $200 Club/Club Business).

## Avoid

- Booking Avis/Budget on avis.com instead of \`cars.united.com\`
- Confusing United Hotels with Renowned Hotels & Resorts`,
      tips: [
        'Book Avis/Budget rentals via cars.united.com to earn United TravelBank cash',
        'Link your MileagePlus number on IHG Premier / Premier Select for semi-annual $25 TravelBank',
        'Match United Hotels vs. Renowned Hotels to your exact card tier',
        'United Business $125 TravelBank requires 5 x $100+ United flights per calendar year'
      ]
    },
    {
      title: 'How to Use Travel Portal Credits',
      slug: 'travel-portal-credits',
      description: 'Use Capital One, Chase, HSBC, and similar travel portal credits with the right booking channel',
      category: 'Travel',
      content: `## What Counts

This guide applies to credits tied to issuer travel and vacation portals, including **Capital One Venture X ($300)**, **Venture X Business ($300)**, **Venture Business ($50)**, **HSBC Elite ($400)**, **Citi / AAdvantage Executive ($500 AA Vacations)**, and the **Chase Sapphire Reserve Select Hotel Credit ($250)**.

## Card-Specific Rules

- **Capital One Venture X / Venture X Business / Venture Business:** Auto-applies at checkout inside Capital One Travel / Business Travel on your **card anniversary** year. *(Note: As of Feb 1, 2026, personal Venture X eliminated free Capital One Lounge guests unless spending $75k/yr, eliminated free Priority Pass guests [$35/visit, rising to $38 on Jan 6, 2027], and charges $125/yr per AU for lounge access; Venture X Business retained up to 2 free Priority Pass guests.)*
- **HSBC Elite ($400):** Earns **$100 per $2,000 cumulative spend** on HSBC Travel per **calendar year** (up to $400 at $8,000 portal spend).
- **Citi / AAdvantage Executive ($500 AA Vacations):** **$250 Jan-Jun + $250 Jul-Dec** on American Airlines Vacations packages combining **2+ travel components** (flight + hotel/car).
- **Chase Sapphire Reserve and Sapphire Reserve for Business ($250 Select Hotel Credit):** ${sapphireSelectHotelTips.join(' ')}

## Safer Use

- Book travel you already need through the required portal.
- Compare portal vs. direct fares before redeeming.
- Leave time before the anniversary or year-end deadline.`,
      tips: [
        'Start inside the required issuer travel portal when specified',
        'HSBC Elite awards $100 per $2,000 spent on HSBC Travel (up to $400/calendar year)',
        'Capital One Travel credits apply at checkout and expire on card anniversary',
        'Compare portal pricing against direct rates first'
      ],
      upcomingChanges: [
        {
          effectiveOn: '2027-01-01',
          summary: 'The 2026 Chase Sapphire Reserve $250 Select Hotel Credit is retired after 12/31/2026.',
          content: `## What Counts

This guide applies to credits tied to issuer travel and vacation portals, including **Capital One Venture X ($300)**, **Venture X Business ($300)**, **Venture Business ($50)**, **HSBC Elite ($400)**, and **Citi / AAdvantage Executive ($500 AA Vacations)** (as well as historical reference for the 2026 **Chase Sapphire Reserve $250 Select Hotel Credit**, retired after 12/31/2026).

## Card-Specific Rules

- **Capital One Venture X / Venture X Business / Venture Business:** Auto-applies at checkout inside Capital One Travel / Business Travel on your **card anniversary** year. *(Note: As of Feb 1, 2026, personal Venture X eliminated free Capital One Lounge guests unless spending $75k/yr, eliminated free Priority Pass guests [$35/visit, rising to $38 on Jan 6, 2027], and charges $125/yr per AU for lounge access; Venture X Business retained up to 2 free Priority Pass guests.)*
- **HSBC Elite ($400):** Earns **$100 per $2,000 cumulative spend** on HSBC Travel per **calendar year** (up to $400 at $8,000 portal spend).
- **Citi / AAdvantage Executive ($500 AA Vacations):** **$250 Jan-Jun + $250 Jul-Dec** on American Airlines Vacations packages combining **2+ travel components** (flight + hotel/car).
- **Chase Sapphire Reserve and Sapphire Reserve for Business ($250 Select Hotel Credit — retired 12/31/2026):** ${sapphireSelectHotelTips.join(' ')}

## Safer Use

- Book travel you already need through the required portal.
- Compare portal vs. direct fares before redeeming.
- Leave time before the anniversary or year-end deadline.`,
        },
      ],
    },
    {
      title: 'How to Use Dining and Restaurant Credits',
      slug: 'dining-credits',
      description: 'Get reimbursed for dining, food delivery, and merchant-specific restaurant credits',
      category: 'Dining',
      content: `## How Dining Credits Work

Dining credits fall into three main buckets:
- 🍽️ **General Restaurant Credits** - Automatic statement credits for MCC 5812 / 5814 restaurant purchases
- 🥤 **Amex Gold Partner Dining Credit ($10/month)** - Enrollment required; active partners are **Grubhub (incl. Seamless), The Cheesecake Factory, Five Guys, Buffalo Wild Wings, and Wonder** *(Goldbelly and Wine.com were removed)*
- 📱 **App-Linked Credits** - DoorDash, inKind, Resy/Tock (see dedicated guides)

## Activation & Usage

1. **Enroll first** where required (Amex Gold $10/mo Dining Credit requires one-time enrollment in your Amex account).
2. **Pay directly** with the eligible card at qualifying merchants or apps.
3. **Track monthly deadlines** — monthly dining credits do not roll over.

## Maximizing Value

- For **Amex Gold**, pickup orders via **Grubhub** or **Wonder** avoid delivery markups, and **Five Guys / Cheesecake Factory / Buffalo Wild Wings** work cleanly in-store or in-app.
- Keep receipts until the statement credit posts (usually within 1-2 billing cycles, often a few days).`,
      tips: [
        'Amex Gold $10/mo Dining partners: Grubhub, The Cheesecake Factory, Five Guys, Buffalo Wild Wings, and Wonder',
        'Enroll Amex Gold Dining Credit before making your first purchase',
        'Monthly dining credits do not roll over',
        'Pickup orders preserve full value without delivery fees'
      ]
    },
    {
      title: 'How to Use Amex Brilliant Dining Credit via DoorDash Amazon Gift Cards',
      slug: 'brilliant-doordash-amazon-gift-card',
      description: 'A technical playbook for converting the monthly Marriott Bonvoy Brilliant dining credit into Amazon balance through DoorDash gift cards',
      category: 'Dining',
      content: `## Best Repeatable Path

The Marriott Bonvoy Brilliant dining credit ($25/month) is a monthly Amex statement credit at worldwide restaurants. One popular community playbook is running it through DoorDash's gift-card marketplace to buy an Amazon eGift card (or Zift multi-brand card) when available.

This is a community data-point path, not an issuer-published method. Test with a small purchase after any DoorDash or Amex coding change.

## Setup

1. Add the Brilliant card directly as a DoorDash payment method.
2. Do not pay with DoorDash gift card balance, Chase DoorDash credits, Apple Pay, or a wallet token if trying to preserve merchant coding.
3. Open DoorDash gift cards; Amazon may appear inside a Zift multi-brand card rather than as a plain Amazon tile.

## Monthly Runbook

1. Buy roughly $25 of eligible eGift value through DoorDash (size the cart to the card charge if discounted).
2. Save the DoorDash receipt until the Amex credit posts, and redeem the Amazon code immediately.
3. Or simply use the Brilliant card for any normal $25+ dining purchase worldwide — it posts automatically without enrollment.`,
      tips: [
        'Use the Brilliant card directly in DoorDash, not wallet tokens or DoorDash balance',
        'Look for Amazon inside Zift multi-brand gift cards if no direct tile appears',
        'Worldwide restaurant dining also triggers the $25/mo credit automatically without enrollment',
        'Mark complete only after the Amex statement credit posts'
      ]
    },
    {
      title: 'How to Use Statement Credits',
      slug: 'statement-credits',
      description: 'Understand how automatic statement credits work and how to ensure you receive them',
      category: 'General',
      content: `## How Statement Credits Work

Statement credits are automatic reimbursements or account bonuses that offset eligible spend or fees:

1. **Enroll if required** in your card issuer's benefits portal
2. **Make a qualifying purchase** (or maintain qualifying balance/relationship tier, such as Charles Schwab Appreciation Bonus)
3. **Wait for posting** — typically 3-10 business days, up to 1-2 billing cycles

## Sapphire Reserve Annual Travel Credit

Chase Sapphire Reserve and Sapphire Reserve for Business both offer this credit. ${sapphireAnnualTravelTips.join(' ')}

## Bilt Cash Note

- **Bilt Cash** expires at 11:59 p.m. Pacific on the last day of the month 12 months after earning. The earliest expiring balance is used first.
- From **January 1, 2027**, new Palladium and Obsidian accounts earn $600 and $100 in annual Bilt Cash respectively. Existing accounts switch on their first Bilt anniversary on or after that date. This is the anniversary of the first day of the first billing cycle starting after opening.
- **Legacy Election** lets Flexible Bilt Cash members keep their current rewards and hotel credits by opting in through the Bilt app before that anniversary. At an automatic switch, any remaining hotel credit expires.
- Monthly Bilt Cash hotel redemptions run through **December 31, 2026**. Starting **January 1, 2027**, Bilt Cash hotel redemptions are limited to **2 per calendar year**.

## Timing & Hygiene

- Keep receipts until the credit posts on your statement
- Track calendar-year vs. card-anniversary resets carefully`,
      tips: [
        'Credits usually post within 1-2 billing cycles, not immediately',
        'Bilt Cash expires at month-end 12 months after earning',
        'Check whether enrollment is required before spending',
        'Keep receipts until the statement credit appears'
      ],
      upcomingChanges: [
        {
          effectiveOn: '2027-01-01',
          summary: 'New Palladium and Obsidian accounts receive $600 or $100 in Bilt Cash. Earlier accounts switch at their Bilt anniversary unless they make a Legacy Election. Bilt Cash hotel redemptions are capped at 2 per calendar year.',
          content: `## How Statement Credits Work

Statement credits are automatic reimbursements or account bonuses that offset eligible spend or fees:

1. **Enroll if required** in your card issuer's benefits portal
2. **Make a qualifying purchase** (or maintain qualifying balance/relationship tier, such as Charles Schwab Appreciation Bonus)
3. **Wait for posting** — typically 3-10 business days, up to 1-2 billing cycles

## Sapphire Reserve Annual Travel Credit

Chase Sapphire Reserve and Sapphire Reserve for Business both offer this credit. ${sapphireAnnualTravelTips.join(' ')}

## Bilt Cash Note

- **Consolidated Anniversary Bilt Cash (Effective Jan 1, 2027):** **Bilt Palladium** issues **$600 Annual Bilt Cash** and **Bilt Obsidian** issues **$100 Annual Bilt Cash** at opening for new accounts and on subsequent Bilt anniversaries. Bilt Cash expires at the end of the month 12 months after earning. The earliest expiring balance is used first.
- **Pre-2027 accounts** keep $50 (Obsidian) or $200 (Palladium) each half-year for eligible hotel bookings until their first Bilt anniversary on or after January 1, 2027. The anniversary uses the first day of the first billing cycle starting after account opening. Unused hotel credit expires at the automatic switch.
- **Legacy Election** lets Flexible Bilt Cash members keep those hotel credits and the old rewards structure by electing in the app before that anniversary. Palladium keeps $200 in annual Bilt Cash. If you switch later, the change is permanent.
- **Bilt Travel Portal Redemption Cap:** Bilt Cash hotel redemptions in the Bilt Travel Portal are limited to **2 per calendar year** with a two-night minimum. Palladium on the new structure gets up to $200 per redemption. Other accounts, including legacy Palladium, use status limits of $100 for Gold/Platinum or $50 for Blue/Silver.

## Timing & Hygiene

- Keep receipts until the credit posts on your statement
- Track calendar-year vs. card-anniversary resets carefully`,
        },
      ],
    },
    {
      title: 'How to Use Amex Hilton Aspire Flight & Platinum Airline Credits',
      slug: 'amex-airline-gift-cards',
      description: 'Use the Hilton Honors Aspire $50/quarter Flight Credit vs. Amex Platinum $200 Airline Fee Credit without mixing up rules',
      category: 'Travel',
      content: `## Hilton Aspire $50/Quarter Flight Credit (Updated Terms)

The **Hilton Honors American Express Aspire Card** no longer uses a $250 single-airline incidental fee credit. Instead, it provides **$50 per calendar quarter ($200/year)** in statement credits on **direct flight purchases** made with any airline (or through Amex Travel):

- ✅ **No airline selection required** — works on any airline
- ✅ **Airfare qualifies** — tickets, taxes/fees, seat upgrades, and baggage fees
- 📅 **Strict calendar quarters:** Jan-Mar, Apr-Jun, Jul-Sep, Oct-Dec (use-it-or-lose-it each quarter)

## Amex Platinum / Business Platinum / Schwab Platinum ($200 Airline Fee Credit)

By contrast, the Platinum **$200 calendar-year** credit covers **incidental fees only** on **one pre-selected U.S. airline**:
1. Select your airline in your Amex account before purchasing (wait 24 hours).
2. Use for checked bags, seat selection, lounge day passes, or onboard food/drinks.
3. Track posting before Dec 31 — charges near year-end can settle in January.`,
      tips: [
        'Hilton Aspire offers $50/calendar quarter on direct flights with ANY airline (no airline selection)',
        'Amex Platinum $200/yr covers incidental fees only on ONE pre-selected airline',
        'Wait 24 hours after selecting an airline on Amex Platinum before charging',
        'Charge quarterly Aspire flights before Mar 31, Jun 30, Sep 30, and Dec 31'
      ]
    },
    {
      title: 'How to Use Amex Resy & Tock Credits via Toast Gift Cards',
      slug: 'resy-toast-gift-cards',
      description: 'Use your Resy & Tock dining credits at participating restaurants, including Toast gift card & deposit notes',
      category: 'Dining',
      content: `## Resy Expanded to Tock (Effective Sept 15, 2026)

All Amex Resy credits now reimburse eligible U.S. restaurant purchases via **both Resy and Tock** (\`resy.com\` and \`exploretock.com\` / Tock app). **One-time enrollment in your Amex account is required.**

## Active Card Allotments

- **Amex Platinum & Schwab Platinum:** **$100 per calendar quarter** ($400/yr: Q1 Jan-Mar, Q2 Apr-Jun, Q3 Jul-Sep, Q4 Oct-Dec)
- **Amex Gold:** **$50 semi-annually** ($100/yr: Jan-Jun & Jul-Dec)
- **Delta Platinum & Platinum Business:** **$10 per month** ($120/yr)
- **Delta Reserve & Reserve Business:** **$20 per month** ($240/yr)

## How to Trigger Cleanly

1. **Enroll the benefit** in your Amex account first and wait 24 hours.
2. **Dine in person** at any U.S. Resy or Tock restaurant and pay with the enrolled Amex card (no reservation required to dine in, though Tock prepaid bookings also work).
3. **Toast Gift Card Playbook (Community Data Points):** Many Resy restaurants process online e-gift cards directly through Toast under the restaurant's merchant descriptor, triggering the Resy credit. Verify the footer shows "Powered by Toast" and test small if using a multi-restaurant group page.

## Common Issues

- Some restaurant groups bill gift cards under a corporate holding entity rather than the Resy restaurant's MCC — test with a small amount early in the period.
- Do not wait until the final days of a quarter or month.`,
      tips: [
        'Enroll first in your Amex account; valid at eligible U.S. Resy and Tock restaurants',
        'Personal & Schwab Platinum get $100/quarter ($400/yr); Gold gets $50 semi-annually ($100/yr)',
        'Toast-powered online gift cards on a single restaurant site frequently trigger the credit',
        'Purchase early in the period so posting delays do not spill into the next window'
      ]
    },
    {
      title: 'How to Use Amex Gold Dunkin Credit via Mobile Gift Card',
      slug: 'amex-gold-dunkin-credit',
      description: 'Load your Dunkin credit directly into the Dunkin mobile app as a gift card',
      category: 'Dining',
      content: `## The Mobile Gift Card Method

The **American Express Gold Card** offers a **$7 monthly Dunkin credit** ($84/year, enrollment required) that can be used by loading funds into the Dunkin mobile app:

1. **Enroll the benefit** in your Amex account first.
2. Open the Dunkin app -> **Scan** -> **Manage / Add Value** -> load **$7 or more** with your **Amex Gold Card**.
3. The $7 statement credit posts within a few days (up to 8-12 weeks per terms), and your app balance never expires.

## Practical Strategy

- Set a reminder on the 1st of each month to reload $7.
- Link Dunkin Rewards to earn points alongside the credit.`,
      tips: [
        'Enroll first in Amex, then load $7+ into the Dunkin mobile app using your Amex Gold Card',
        'App wallet balance carries forward even though the $7 monthly credit does not roll over',
        'Set a monthly reminder on the 1st so you never miss a month'
      ]
    },
    {
      title: 'How to Use DoorDash, Instacart, Home Chef, and Meal Delivery Credits',
      slug: 'delivery-grocery-credits',
      description: 'Use DoorDash, Instacart, Home Chef, and Wyndham meal-delivery credits without missing app or expiration rules',
      category: 'Dining',
      content: `## Start With Direct Card Setup

Add the eligible card directly inside the app (avoid Apple Pay/wallet tokens when terms require direct card billing).

## Card-Specific Rules

- **Chase DoorDash Promos:**
  - **CSR:** $35/mo ($15 restaurant/general + two $10 non-restaurant promos; DashPass required; through 12/31/2029)
  - **CSR Business:** $25/mo ($5 restaurant + two $10 non-restaurant; through 12/31/2027)
  - **CSP ($10/mo through 2029-12-31), Ink Preferred ($10/mo through 2027-12-31), IHG Premier / Business / Select ($10/mo through 2027-12-31), Robinhood Platinum ($10/mo):** Non-restaurant / grocery / convenience pickup promos (DashPass required).
- **Instacart Credits:**
  - **United Explorer / Business / IHG cards:** $10/mo (through 12/31/2027); **United Quest:** $15/mo ($10 + $5); **United Club / Club Business:** $20/mo (two $10 credits); **HSBC Elite:** $10/mo on **second order** (through 1/31/2027).
- **Amex Blue Cash Everyday Home Chef ($15/month):** Must sign up via \`homechef.com/blue-cash-everyday\` and pay with BCE.
- **Wyndham Earner Plus ($25 semi-annual) & Premier ($10/month):** Reimburses eligible U.S. meal delivery / food delivery app charges automatically.

## Pickup Tip

- Use **in-store pickup** on DoorDash non-restaurant $10 promos (7-Eleven, Wawa, grocery stores, liquor stores) to avoid delivery fees and tips erasing the credit.`,
      tips: [
        'Use pickup orders on $10 DoorDash non-restaurant promos to capture full value without delivery fees',
        'Activate complimentary DashPass or Instacart+ before ordering',
        'Amex Blue Cash Everyday requires subscribing via homechef.com/blue-cash-everyday',
        'HSBC Elite $10 Instacart credit applies on your second Instacart order each month (ends 1/31/2027)'
      ]
    },
    {
      title: 'How to Use Chase Exclusive Tables & Fine Dining Credits',
      slug: 'chase-fine-dining-credit',
      description: 'Use Chase Sapphire Reserve Exclusive Tables dining credits cleanly across semi-annual windows',
      category: 'Dining',
      content: `## Confirm Eligibility

The **Chase Sapphire Reserve** **$150 semi-annual dining credit** (Jan-Jun and Jul-Dec) applies to participating **Sapphire Reserve Exclusive Tables** restaurants curated with OpenTable.

## How to Use

1. Browse the Exclusive Tables restaurant list in Chase / OpenTable before dining.
2. Pay the restaurant bill (dine-in or qualifying restaurant-processed charges) with your CSR card.
3. Track each semi-annual $150 window separately.

## Avoid

- Assuming every restaurant on OpenTable qualifies — verify Exclusive Tables eligibility first
- Paying through unsupported third-party delivery apps`,
      tips: [
        'Verify the restaurant is on the Sapphire Reserve Exclusive Tables list before dining',
        'Pay directly at the restaurant with your Chase Sapphire Reserve card',
        'Track Jan-Jun and Jul-Dec $150 windows separately'
      ]
    },
    {
      title: 'How to Use Saks Credits (Discontinued July 1, 2026)',
      slug: 'saks-credit',
      description: 'Historical guide for the discontinued Amex Platinum Saks Fifth Avenue credit (ended after H1 2026)',
      category: 'Shopping',
      content: `## Program Status: Discontinued Effective July 1, 2026

> **Important:** American Express **permanently discontinued** the Shop Saks with Platinum benefit ($50 Jan-Jun / $50 Jul-Dec) effective **July 1, 2026** following Saks Global's Chapter 11 restructuring. The final active window closed **June 30, 2026**; H2 2026 was eliminated.

## Historical Reference (For Prior 2026 Claims & Saks-Style Credits)

- H1 2026 ($50 Jan-Jun) remains counted toward 2026 YTD ROI in Perks Reminder if you claimed it before June 30, 2026.
- For general Saks-style merchant credits: enroll first if required, buy directly from the full-line store (excluding OFF 5TH), and avoid online eGift cards.`,
      tips: [
        'Amex Platinum Saks credit was discontinued July 1, 2026 (final window ended June 30, 2026)',
        'Historical H1 2026 claims stay preserved in your YTD ROI ledger',
        'Do not attempt new Saks purchases expecting Platinum reimbursement'
      ]
    },
    {
      title: 'How to Use Lululemon Credits',
      slug: 'lululemon-credit',
      description: 'Use quarterly Lululemon credits with direct checkout and period-aware tracking',
      category: 'Shopping',
      content: `## How to Use

1. Enroll the $75/quarter Lululemon benefit in your Amex Platinum or Schwab Platinum account.
2. Shop directly at U.S. Lululemon stores or \`lululemon.com\` (excludes outlet/third-party marketplaces unless specified).
3. Pay with the enrolled Amex card before quarter-end (Mar 31, Jun 30, Sep 30, Dec 31).

## Gift Card Data Points

- Community data points show **in-store physical gift cards** and **online physical gift cards** have worked, whereas **online eGift cards** commonly fail to reimburse. Test small early in the quarter if relying on gift cards.

## Avoid

- Online eGift cards
- Placing orders on the final days of the quarter when shipment/billing occurs after quarter-end`,
      tips: [
        'Enroll first in Amex Platinum / Schwab Platinum before purchasing',
        'Order early in the quarter so shipping/posting lands before quarter-end',
        'In-store or physical gift cards have stronger data points than online eGift cards',
        'Avoid marketplace checkouts or returns until the credit posts'
      ]
    },
    {
      title: 'How to Use Citi Splurge Credits',
      slug: 'citi-splurge-credit',
      description: 'Use Citi Splurge credits by activating up to 2 eligible brands each year',
      category: 'Shopping',
      content: `## Active Eligible Brands

Select and activate your preferred brand(s) in the Citi portal before spending (calendar year Jan 1 - Dec 31):
- **Citi Strata Elite ($200/yr, pick up to 2):** 1stDibs, American Airlines, Best Buy, Future Personal Training, Live Nation.
- **Citi / AAdvantage Globe ($100/yr):** 1stDibs, AAdvantage Hotels, Future Personal Training, Live Nation.

## How to Use

1. Enroll/select eligible brands in your Citi account first.
2. Buy directly from the selected merchant using the eligible Citi card.
3. Leave buffer days before Dec 31 for the transaction to post.`,
      tips: [
        'Select your eligible Splurge brand(s) in the Citi portal before buying',
        'Strata Elite covers up to $200/yr (Best Buy, AA, Live Nation, 1stDibs, Future); Globe covers $100/yr',
        'Use direct merchant checkout before year-end posting cutoff'
      ]
    },
    {
      title: 'How to Use StubHub Credits',
      slug: 'stubhub-credit',
      description: 'Use Chase Sapphire Reserve semi-annual StubHub / viagogo ticket credits cleanly',
      category: 'Entertainment',
      content: `## How to Use

1. **Activate the benefit** in your Chase account (required once; $150 Jan-Jun + $150 Jul-Dec through 12/31/2027).
2. Buy event tickets directly on **StubHub** or **viagogo**.
3. Pay directly with your **Chase Sapphire Reserve** card (avoid wallet overlays if terms exclude them).
4. Buy early enough before June 30 / Dec 31 for the charge to post in the intended half.`,
      tips: [
        'Activate the StubHub/viagogo benefit in your Chase portal first',
        'Runs $150 Jan-Jun and $150 Jul-Dec through Dec 31, 2027',
        'Use the Chase Sapphire Reserve directly at checkout'
      ]
    },
    {
      title: 'How to Use Uber One Credits',
      slug: 'uber-one-credit',
      description: 'Track Uber One membership reimbursements and renewal timing',
      category: 'Membership',
      content: `## Setup

1. Add your eligible Amex Platinum / Schwab Platinum card to Uber.
2. Subscribe to an eligible **Uber One** monthly or annual plan (up to $120/calendar year).
3. Keep the Platinum card as the billing payment method (avoid Apple/Google App Store billing).
4. Set a reminder ahead of annual renewal.`,
      tips: [
        'Bill Uber One directly through Uber using the eligible Platinum card',
        'Avoid Apple App Store / Google Play in-app billing',
        'Up to $120 per calendar year across monthly or annual plans'
      ]
    },
    {
      title: 'How to Use CLEAR Credits',
      slug: 'clear-credit',
      description: 'Use CLEAR+ membership credits ($219/yr) across Amex Platinum, Business Platinum, Green, Schwab, and Hilton Aspire',
      category: 'Membership',
      content: `## Setup

1. Sign up or renew directly at \`clearme.com\` (up to **$219/calendar year** — covers full standard CLEAR+ annual membership).
2. Pay directly with your eligible Amex card (**Personal Platinum, Business Platinum, Schwab Platinum, Green Card, or Hilton Aspire**).
3. Enrollment in Amex may be required on newer cards; verify benefit status before renewing.

## Pro Tip

- If you hold multiple Amex cards with CLEAR+ credits, assign one to a partner or family member's separate CLEAR+ account.`,
      tips: [
        'CLEAR+ increased to $219/year and is fully covered on Platinum, Biz Plat, Schwab, Green, and Aspire',
        'Pay directly at clearme.com with the eligible Amex card',
        'Use extra CLEAR+ credits across multiple cards for household members'
      ]
    },
    {
      title: 'How to Use Oura Ring Credits',
      slug: 'oura-credit',
      description: 'Use Oura hardware credits with straightforward direct checkout and receipt tracking',
      category: 'Shopping',
      content: `## How to Use

1. Enroll the **$200 Annual Oura Ring Credit** in your Amex Platinum / Schwab Platinum account.
2. Purchase an eligible Oura Ring directly at **ouraring.com** (note: memberships and third-party retailers like Best Buy/Amazon do not trigger the credit).
3. Pay with the enrolled Platinum card on a single transaction before Dec 31.`,
      tips: [
        'Enroll first in Amex, then purchase an Oura Ring directly at ouraring.com',
        'Third-party retailers and monthly Oura app subscriptions typically do not qualify',
        'Keep order and shipping confirmations until the credit posts'
      ]
    },
    {
      title: 'How to Use Blacklane Credits',
      slug: 'blacklane-credit',
      description: 'Use Citi Strata Elite semi-annual Blacklane chauffeur credits',
      category: 'Transportation',
      content: `## How to Use

1. Book directly through **Blacklane** (\`blacklane.com\` or Blacklane app).
2. Pay with your **Citi Strata Elite** card ($100 Jan-Jun + $100 Jul-Dec).
3. Complete the booking early enough before June 30 / Dec 31 so the charge settles inside the window.`,
      tips: [
        'Book directly with Blacklane using Citi Strata Elite ($100 Jan-Jun + $100 Jul-Dec)',
        'Confirm service coverage in your destination city before travel',
        'Allow posting time before June 30 and December 31'
      ]
    },
    {
      title: 'How to Use Southwest Travel Credits & Flight Discounts',
      slug: 'southwest-travel-credit',
      description: 'Navigate Southwest post-2026 flight discount promo codes and legacy retired credits',
      category: 'Travel',
      content: `## Post-2026 Southwest Perks

Following Southwest's 2025/2026 assigned-seating overhaul:
- **Retired (Ended 12/31/2025):** Priority's **$75 annual travel credit**, **4 Upgraded Boardings**, and Plus/Premier **EarlyBird Check-In** credits were discontinued after 2025-12-31.
- **Active Annual Flight Discounts:** **Southwest Plus (10%)**, **Southwest Premier (15%)**, and **Southwest Premier Business (15%)** now grant an **annual Southwest flight discount promo code** each cardmember anniversary year (valid on Wanna Get Away Plus / Anytime / Business Select; **excludes Basic fares**).
- **10,000 Companion Pass Qualifying Points Boost:** All 4 personal/business cards now receive 10,000 Companion Pass qualifying points per calendar year.

## How to Use Your Promo Code

1. Retrieve your annual promo code in your Southwest Rapid Rewards account after card renewal.
2. Apply it on Southwest.com when booking an eligible non-Basic fare before expiration.`,
      tips: [
        'EarlyBird, Upgraded Boardings, and the $75 Priority travel credit ended Dec 31, 2025',
        'Plus (10%) and Premier / Premier Business (15%) grant an annual flight discount promo code',
        'Discount codes exclude Basic fares — check fare class before booking'
      ]
    },
    {
      title: 'How to Use Shopping & Wholesale Club Credits',
      slug: 'shopping-credits',
      description: 'Use wholesale club, Giftcards.com, and brand shopping credits without missing enrollment or period rules',
      category: 'Shopping',
      content: `## Covered Credits

- **Sapphire Reserve for Business ($50 Jan-Jun + $50 Jul-Dec):** Direct purchases at \`giftcards.com/reservebusiness\` (through 10/31/2028).
- **Wyndham Earner Business & Wyndham Earner Premier ($65/calendar year):** Qualifying U.S. wholesale club memberships (Costco, Sam's Club, BJ's).

## Practical Workflow

1. Buy directly from the exact required URL or merchant (e.g., \`giftcards.com/reservebusiness\`, not generic gift card pages).
2. Use the exact card carrying the benefit.
3. Leave buffer time before June 30 or Dec 31 for the transaction to post.`,
      tips: [
        'CSR Business $50 semi-annual credit requires checkout at giftcards.com/reservebusiness',
        'Wyndham Business & Premier $65 wholesale club credit covers Costco, Sam\'s Club, or BJ\'s',
        'Allow posting time before period-end'
      ]
    },
    {
      title: 'How to Use Business Service, SaaS & AI Credits',
      slug: 'business-service-credits',
      description: 'Redeem Dell, Adobe, ChatGPT Business, Squarespace, Google Workspace, ZO, Expensify, Indeed, Wireless, and One AP credits cleanly',
      category: 'Business Services',
      content: `## Key 2026 Business Credits

- **Amex Business Platinum:**
  - **Dell Technologies:** $150 base credit + $1,000 bonus credit after **$5,000** eligible Dell spend per calendar year (enrollment required).
  - **Adobe:** $250 annual credit after $600 Adobe spend.
  - **ChatGPT Business ($300/yr):** Direct U.S. OpenAI ChatGPT Business billing (\`openai.com\`), enrollment required.
  - **ZO Membership by Tishman Speyer ($500/yr):** ZO / Studio event space bookings or Dining Club membership (plus complimentary ZO Clubhouse & 4 Studio day passes/mo).
  - **Indeed ($90/quarter)** & **U.S. Wireless ($10/month):** Calendar quarter / monthly direct billing.
  - **One AP ($2,400/yr)** & **Amex Travel Flight ($1,200/yr):** Unlocked for the following calendar year after $250,000 spend (also on **Amex Graphite Business Cash Unlimited**).
- **Amex Business Gold:**
  - **Squarespace ($150/yr):** Direct U.S. purchases at \`squarespace.com\` or \`acuityscheduling.com\` (enrollment required).
  - **ChatGPT Business ($300/yr):** Direct OpenAI ChatGPT Business purchases (enrollment required).
- **Sapphire Reserve for Business:** **$200/yr Google Workspace** (direct purchases; through 12/31/2027) & **$200 semi-annual ZipRecruiter** (through 12/31/2027).
- **IHG One Rewards Business:** **$100/yr Expensify** credit (calendar year).
- **Capital One Venture Business:** **$50/yr Software & Advertising** credit (anniversary year) & **Spark Cash Plus:** **$150 Annual Fee Refund** after $150,000 spend.
- **Wyndham Earner Business:** **$50/yr Accounting Software** credit (calendar year) & **Citi AA Business (eff. 1/24/2027):** **25% off Melio**.

## Execution Checklist

1. Enroll the benefit in your issuer portal first (especially Amex Business credits).
2. Bill subscriptions directly to the card (never through Apple/Google app stores).
3. Keep checkout simple and save invoices until credits post.`,
      tips: [
        'Enroll first on Amex Business Platinum / Gold before charging Dell, Adobe, ChatGPT Business, Squarespace, or Indeed',
        'Business Platinum Dell credit is $150 base + $1,000 bonus after $5,000 Dell spend',
        'Bill ChatGPT Business, Google Workspace, Squarespace, and wireless directly to the card',
        'Watch calendar-year vs. quarterly vs. anniversary reset rules'
      ]
    },
    {
      title: 'How to Use Amex Business Gold Flexible Business Credits (UPS.com & Office Supply)',
      slug: 'business-gold-office-supply-gift-cards',
      description: 'Use the monthly Amex Business Gold $20 Flexible Business credit at UPS.com, Grubhub, or U.S. office-supply stores',
      category: 'Business Services',
      content: `## Partner Update (Effective October 1, 2026)

Effective **October 1, 2026**, American Express replaced **FedEx** with **UPS.com** on the Business Gold **$20 Monthly Flexible Business Credit** ($240/year). Active eligible U.S. categories are:
- **UPS.com** (small-parcel shipping purchased online at \`ups.com\`; UPS Stores and UPS Freight are excluded)
- **Grubhub** (incl. Seamless)
- **U.S. Office Supply Stores** (e.g., Staples, Office Depot/OfficeMax)

## Office-Supply Runbook

1. **Enroll** the Flexible Business Credit in your Amex account first and wait up to 24 hours.
2. Spend directly at \`ups.com\`, Grubhub, or an eligible U.S. office-supply store (~$20/month).
3. **Community Gift-Card Notes:** Direct merchant gift cards (e.g., Amazon or retail store cards at Staples/Office Depot) have had positive community data points, whereas prepaid Visa/Mastercard cash-equivalent cards are explicitly excluded under Amex terms and carry clawback/level-3 scrutiny risk.

## Avoid

- Shipping at a physical **The UPS Store** (excluded — must be \`ups.com\`!)
- Expecting FedEx charges on/after Oct 1, 2026 to trigger the credit
- Buying prepaid VGC/MGC cash equivalents`,
      tips: [
        'UPS.com replaced FedEx effective Oct 1, 2026 (physical UPS Stores are excluded)',
        'Enroll first in Amex Business Gold and wait 24 hours before charging',
        'Grubhub pickup or U.S. office-supply stores (Staples/Office Depot) also trigger the $20/mo credit',
        'Prefer ordinary purchases or merchant gift cards over prepaid cash equivalents'
      ]
    },
    {
      title: 'How to Use Entertainment & Streaming Credits',
      slug: 'entertainment-credits',
      description: 'Set up streaming, digital entertainment, Disney+, Apple TV/Music, Peacock, and event credits reliably',
      category: 'Entertainment',
      content: `## Setup

1. **Enroll if required** (Amex Platinum $25/mo Digital Entertainment and Blue Cash Disney Streaming require enrollment).
2. **Pay the streaming service directly** at the provider's website — avoid Apple App Store, Google Play, or Amazon Prime Channel billing unless terms explicitly include it.
3. **Verify card-specific services:**
   - **Amex Platinum / Schwab Platinum ($25/mo):** Disney+, Hulu, ESPN+, Paramount+, standalone Peacock, YouTube Premium, YouTube TV, NYT, WSJ.
   - **Amex Blue Cash Preferred ($10/mo) & Blue Cash Everyday ($7/mo):** Direct DisneyPlus.com, Hulu.com, or Stream.ESPN.com.
   - **Chase Sapphire Reserve ($27/mo; $324/yr):** Apple TV & Apple Music (activate via Chase by 6/22/2027).
   - **Chase Sapphire Preferred ($180 value):** 1-Year Apple TV subscription (activate by 12/31/2026).
   - **HSBC Elite ($3/mo):** Peacock via World Elite Mastercard (through 12/31/2027).
   - **Wyndham Earner Premier ($100/yr):** Eligible U.S. streaming services.
   - **Citi AA Platinum Select (eff. 1/24/2027):** 50% off annual FOX One subscription.`,
      tips: [
        'Bill streaming services directly on the provider website — avoid Apple/Google App Store billing',
        'CSR Apple TV & Apple Music ($27/mo) must be activated by 6/22/2027. Activate CSP Apple TV by 12/31/2026 for at least 12 months',
        'Enroll Amex Platinum Digital Entertainment and Blue Cash Disney Streaming before charging'
      ]
    },
    {
      title: 'How to Use Membership & Lounge Credits',
      slug: 'membership-credits',
      description: 'Track Walmart+, Peloton, Equinox, Priority Pass, United Club, Admirals Club, and Alaska Lounge+ memberships',
      category: 'Membership',
      content: `## Covered Memberships

- **Walmart+ ($12.95/mo + tax on Amex Plat / Biz Gold / Schwab; $98/yr on Citi AA Platinum Select eff. 1/24/2027):** Subscribe directly to the **monthly** Walmart+ plan (excludes Walmart+ Upsell/Business+) and pay with the enrolled card.
- **Peloton ($10/mo on CSR through 12/31/2027):** Requires activation in Chase; applies to Peloton All-Access or App memberships.
- **Equinox ($300/yr on Amex Plat / Schwab):** Enrollment required; valid on Equinox club memberships or Equinox+ digital app.
- **Priority Pass Select & Lounge Programs:**
  - **Capital One Venture X:** Primary cardholder only starting Feb 1, 2026 ($35/guest in 2026, $38 on Jan 6, 2027; $125/yr per AU for lounge access). **Venture X Business** retains up to 2 free Priority Pass guests.
  - **Ritz-Carlton / HSBC Elite / BofA Premium Rewards Elite / Bilt Palladium / U.S. Bank Altitude Reserve & Connect / JetBlue Premier / Robinhood Platinum:** Enroll through the card portal and check guest limits before traveling.
  - **Atmos Ascent ($100 off Alaska Lounge+)** & **Citi AA Executive (Admirals Club)** / **United Club**: Membership activates automatically or via loyalty link.`,
      tips: [
        'Amex Walmart+ credit requires the monthly plan (not annual) on Platinum, Business Gold, and Schwab',
        'Capital One Venture X no longer includes free lounge guests or AU lounge access (since Feb 1, 2026)',
        'Enroll Priority Pass Select in your issuer portal before arriving at the airport',
        'Track annual renewal dates to prevent unwanted paid renewals'
      ]
    },
    {
      title: 'How to Use Security Screening Credits',
      slug: 'security-screening-credits',
      description: 'Redeem Global Entry ($120), TSA PreCheck ($78-$85), or NEXUS application-fee credits',
      category: 'Travel',
      content: `## Steps

1. **Apply or renew through the official government site** (\`ttp.dhs.gov\` or authorized TSA PreCheck enrollment provider such as IDEMIA / Telos / CLEAR TSA PreCheck).
2. **Pay the application fee directly with the eligible card** ($120 Global Entry fee effective since Oct 2024).
3. **Wait for the statement credit**, usually within 1-2 billing cycles.

## Timing & Sharing

- Most cards reset every **4 years (48 months)** from the prior credit date (**HSBC Elite** resets every **4.5 years / 54 months**).
- If you already have Global Entry, pay someone else's official application fee with your spare card credit.`,
      tips: [
        'Pay the official ttp.dhs.gov or authorized enrollment fee with the eligible card',
        'Global Entry fee is $120 and resets every 4 years (4.5 years on HSBC Elite)',
        'You can pay for a partner or family member if you already have coverage',
        'Avoid third-party application helper websites'
      ]
    },
    {
      title: 'Benefit Usage Checklist',
      slug: 'benefit-checklist',
      description: 'Checklist for free night awards, companion fares, quarterly category activations, Costco certificates, and passes',
      category: 'General',
      content: `## Checklist

1. **Confirm when the benefit deposits** (account anniversary, Feb statement close, or Jan/Apr/Jul/Oct calendar quarter).
2. **Record the expiration date** in Perks Reminder immediately.
3. **Complete required quarterly activations** (Chase Freedom Flex & Discover it 5% categories, Citi Strata 3x self-select, U.S. Bank Shopper Cash 6%/3% categories).

## Key Non-Cash Perks to Watch

- **Costco Anywhere Visa Reward Certificate:** Issued after the **February statement closes** and **expires December 31** — must be redeemed **in-warehouse** (cannot be redeemed on Costco.com).
- **Atmos Summit & Business Passes:** 2 Lounge + 2 Wi-Fi passes/qtr (Summit) or 1 Lounge pass/qtr (Business) **expire at each quarter-end**.
- **Free Night Awards & Companion Certificates:** Track point caps (e.g., IHG rising 40k -> 50k in 2027, Marriott 25k top-offs) and spend thresholds ($6k Alaska Ascent, $15k Surpass/Hyatt/Bevy/Bountiful, $30k Citi AA Biz/BA/Aer Lingus/Iberia).`,
      tips: [
        'Costco Anywhere Visa reward certificate issues after Feb statement and expires Dec 31 (in-warehouse only)',
        'Activate quarterly 5%/6%/3x categories before spending (Freedom Flex, Discover it, Citi Strata, US Bank Shopper)',
        'Atmos Summit/Business quarterly lounge and Wi-Fi passes expire at the end of every calendar quarter',
        'Track spend thresholds and certificate expiration dates in Perks Reminder'
      ]
    },

    {
      title: 'How to Use Citi inKind Dining Credits',
      slug: 'inkind-dining-credit',
      description: 'Use the Citi / AAdvantage Executive $200 semi-annual inKind dining credit ($100 Jan-Jun + $100 Jul-Dec)',
      category: 'Dining',
      content: `## Setup & Timing

The **Citi / AAdvantage Executive World Legend Mastercard** includes **$200 per calendar year** in dining credits via **inKind** (**$100 Jan-Jun** and **$100 Jul-Dec**):

1. Download the **inKind** app and add your Citi / AAdvantage Executive card as a payment method.
2. Dine at any participating inKind restaurant or cafe and **pay the check through the inKind app** using your linked Executive card.
3. No minimum spend is required per visit — unused credit applies across multiple visits within the half-year.

## Watch Outs

- **Strict 4:00 AM CST Cutoff:** Unused H1 balance expires **July 1 at 4:00 AM CST**, and H2 expires **January 1 at 4:00 AM CST** (do not wait until New Year's Eve night).
- **Shared Pool:** Primary cardmember and authorized users share one $100 semi-annual pool.`,
      tips: [
        'Add your Citi AA Executive card inside the inKind app and pay checks in-app',
        'H1 ($100) expires July 1 at 4:00 AM CST; H2 ($100) expires Jan 1 at 4:00 AM CST',
        'Primary and authorized user cards share the same $100 semi-annual credit pool',
        'No minimum order amount — can be split across multiple restaurant visits'
      ]
    },
    {
      title: 'How to Use Turo Car Rental Credits',
      slug: 'turo-rental-credit',
      description: 'Redeem Citi / AAdvantage Globe ($240/yr) and Platinum Select ($180/yr) Turo car rental credits',
      category: 'Transportation',
      content: `## Card Allowances

- **Citi / AAdvantage Globe:** Up to **$240 per calendar year** (**$30 per completed trip**, max 8 trips/year). Link your card at \`turo.com/globe\` before booking.
- **Citi / AAdvantage Platinum Select:** Up to **$180 per calendar year** (**$30 per completed trip**, max 6 trips/year).

## How to Trigger

1. Link your eligible Citi / AAdvantage card in your **Turo** account before booking.
2. Book and **complete** an eligible Turo rental paid with that card.
3. The **$30 statement credit posts after trip completion**, not at reservation time.

## Avoid

- Expecting the credit on cancelled trips or before the trip finishes
- Paying with Apple Pay/wallet balance if terms require the linked Citi card directly`,
      tips: [
        'Link your eligible Citi AA card in Turo first (turo.com/globe for Globe)',
        'Globe gets up to 8 x $30 ($240/yr); Platinum Select gets up to 6 x $30 ($180/yr)',
        'Statement credits post per completed trip, not at initial booking',
        'Both reset every calendar year (Jan 1 - Dec 31)'
      ]
    },
    {
      title: 'How to Use Bank of America & PenFed Airline & Lifestyle Credits',
      slug: 'bofa-airline-lifestyle-credits',
      description: 'Use Bank of America Premium Rewards ($100), Elite ($300 Airline + $150 Lifestyle), and PenFed Pathfinder ($100) credits',
      category: 'Travel',
      content: `## Why These Credits Are Easy to Use

Unlike Amex Platinum, **Bank of America Premium Rewards ($100)**, **Premium Rewards Elite ($300)**, and **PenFed Pathfinder ($100)** airline incidental credits require **NO airline pre-selection**:

- ✈️ **Qualifying Carriers:** Domestic U.S. airlines (American, Delta, United, Southwest, Alaska, JetBlue, etc.).
- 💺 **Eligible Incidental Charges:** Checked bags, seat upgrades/selection, priority boarding, lounge day passes, onboard Wi-Fi/food/drinks, and change fees.
- 📅 **Calendar-Year Reset:** All three airline credits and the BofA Lifestyle credit reset **Jan 1 - Dec 31**.

## BofA Premium Rewards Elite $150 Lifestyle Credit

Covers automatic statement reimbursements across **video streaming**, **food delivery** (DoorDash, Uber Eats, Grubhub), **fitness subscriptions**, and **rideshare** (Uber, Lyft) on qualifying merchant codes — no enrollment needed.`,
      tips: [
        'No annual airline selection is required on BofA Premium Rewards, Elite, or PenFed Pathfinder',
        'Covers seat upgrades, checked bags, lounge passes, and inflight charges on qualifying domestic carriers',
        'BofA Premium Rewards Elite $150 Lifestyle credit triggers automatically on streaming, delivery, fitness, and rideshare',
        'All reset per calendar year (Jan 1 - Dec 31)'
      ]
    },
    {
      title: 'How to Use U.S. Bank Altitude Reserve Travel Center Credits',
      slug: 'usbank-altitude-travel-credit',
      description: 'Use the U.S. Bank Altitude Reserve $325 Travel Center credit after the December 2025 rule change',
      category: 'Travel',
      content: `## Critical December 15, 2025 Rule Change

Effective **December 15, 2025**, U.S. Bank **removed dining and direct travel purchases** from the Altitude Reserve **$325 annual credit**. The credit now applies **exclusively to prepaid travel bookings made through the U.S. Bank Travel Center**.

## How to Use

1. Sign into the **U.S. Bank Travel Center** portal (\`myrewards.usbank.com\`).
2. Book a qualifying **prepaid** flight, hotel, or car rental using your **U.S. Bank Altitude Reserve** card.
3. Credits automatically offset up to **$325 per cardmember anniversary year**.

## Additional 2026 Notes

- Real-Time Rewards travel redemption rate moved from 1.5¢ to 1.0¢, while point transfers to travel partners launched.
- **8 Priority Pass Select visits/year** and **$100 Global Entry/TSA PreCheck (4 yrs)** remain active for existing cardholders.`,
      tips: [
        'Effective Dec 15, 2025, dining and direct travel no longer trigger the $325 credit',
        'You must book prepaid flights, hotels, or cars inside the U.S. Bank Travel Center',
        'Resets each cardmember anniversary year',
        'Remember to use your 8 annual Priority Pass Select lounge visits'
      ]
    },
    {
      title: 'How to Use Wells Fargo Travel & One Key+ Credits',
      slug: 'wells-fargo-travel-credits',
      description: 'Use the $50 airline credit on Autograph Journey or Premier Autograph and the $100 One Key+ anniversary bonus',
      category: 'Travel',
      content: `## Wells Fargo Autograph Journey and Premier Autograph ($50 Annual Airline Credit)

- ${autographAirlineCredit.usageTips[0]}
- ${autographAirlineCredit.usageTips[1]} A fee assessed on November 10 means a December 1 reset. Allow up to 60 days for the credit.

## One Key+ ($100 Annual OneKeyCash Anniversary Bonus)

- **Trigger:** Deposits **$100 in OneKeyCash** into your linked One Key account each **card anniversary** (regardless of spend).
- **Where to Spend:** Redeem across **Expedia, Hotels.com, and Vrbo** on eligible stays, flights, or packages.`,
      tips: [
        autographAirlineCredit.usageTips[0],
        'One Key+ deposits $100 OneKeyCash on card anniversary for Expedia, Hotels.com, or Vrbo',
        'Check your One Key account after renewal to confirm the $100 deposit posted'
      ]
    },
    {
      title: 'How to Use JetBlue Vacations & TrueBlue Travel Credits',
      slug: 'jetblue-travel-credits',
      description: 'Use JetBlue Plus ($100 JetBlue Vacations) and JetBlue Premier ($300 TrueBlue Travel) statement credits',
      category: 'Travel',
      content: `## JetBlue Premier ($300 TrueBlue Travel Credit)

- **Updated Terms:** Works on any eligible booking through **TrueBlue Travel** (formerly Paisly) — **no minimum spend or $50-per-$250 increment cap**.
- **Covers:** Hotels, vacation rentals, car rentals, activities, and packages booked via TrueBlue Travel per **calendar year (Jan-Dec)**.

## JetBlue Plus ($100 JetBlue Vacations Credit)

- **Trigger:** Book a **$100+ JetBlue Vacations** flight + hotel or flight + cruise package each **calendar year** (Jan 1 - Dec 31) with your JetBlue Plus card.`,
      tips: [
        'JetBlue Premier $300 TrueBlue Travel credit no longer has a $250 transaction minimum',
        'JetBlue Plus $100 credit requires a $100+ package booked through JetBlue Vacations',
        'Both reset every calendar year (Jan 1 - Dec 31)'
      ]
    },
    {
      title: 'How to Use Wyndham Earner Credits & Insider Perks',
      slug: 'wyndham-earner-credits',
      description: 'Use refreshed June 2026 Wyndham Earner Business, Plus, and Premier credits cleanly',
      category: 'Travel',
      content: `## June 17, 2026 Wyndham Refresh Summary

- **Wyndham Earner Premier ($395):**
  - **$100 Wyndham Hotel Credit:** $100+ aggregate direct spend at Wyndham properties per **calendar year**.
  - **$10/mo Meal Delivery** & **$100/yr Streaming** & **$65/yr Wholesale Club** (Costco, Sam's, BJ's).
  - **$95 Wyndham Rewards Insider Membership:** Enroll using your Premier card each **anniversary year**.
- **Wyndham Earner Business ($149):** **$65 Wholesale Club** + **$50 Accounting Software** credit (both calendar year).
- **Wyndham Earner Plus ($95):** **$25 Jan-Jun + $25 Jul-Dec Meal Delivery Credit**.`,
      tips: [
        'Wholesale club ($65), Wyndham hotel ($100), streaming ($100), and accounting ($50) reset per calendar year',
        'Wyndham Earner Plus meal delivery resets semi-annually ($25 Jan-Jun + $25 Jul-Dec)',
        'Premier cardholders should enroll complimentary Wyndham Rewards Insider ($95 value)'
      ]
    },
    {
      title: 'How to Use Robinhood Platinum Credits',
      slug: 'robinhood-platinum-credits',
      description: 'Maximize over $2,100 in Robinhood Platinum travel, dining, Waymo, Function Health, and WHOOP credits',
      category: 'Travel',
      content: `## Calendar-Window & Asymmetry Rules

The **Robinhood Platinum Card ($695)** packs high-frequency credits with two notable **January / December step-ups**:

- **Flights ($150 Jan-Jun + $150 Jul-Dec):** Direct airline purchases or Robinhood Travel Portal flights.
- **Hotels ($250 Jan-Jun + $250 Jul-Dec):** Prepaid **2+ night stay** via **Robinhood Travel Portal**.
- **Dining ($250/yr):** **$20/month**, stepping up to **$30 in January** at participating dining merchants.
- **Waymo ($250/yr):** **$20/month**, stepping up to **$30 in December** on autonomous Waymo rides.
- **DoorDash ($10/mo):** Link card in DoorDash (DashPass included).
- **Annual Wellness Credits (Jan-Dec):** **$365 Function Health** & **$239 WHOOP Peak** membership/hardware billed directly with the card.`,
      tips: [
        'Dining credit is $20/mo Feb-Dec and $30 in January; Waymo is $20/mo Jan-Nov and $30 in December',
        'Hotel $250 semi-annual credits require prepaid 2+ night stays in the Robinhood Travel Portal',
        'Bill Function Health ($365) and WHOOP Peak ($239) directly to your Robinhood Platinum card',
        'Flights ($150 H1/H2) work both direct with airlines and in the Robinhood Travel Portal'
      ]
    },
    {
      title: 'How to Use IHG Food & Beverage, Airline & Expensify Credits',
      slug: 'ihg-food-and-airline-credits',
      description: 'Use the October 2026 IHG Premier, Business, and Premier Select F&B vouchers, airline credits, and Expensify credits',
      category: 'Travel',
      content: `## October 1, 2026 IHG Refresh Rules

- **Quarterly IHG Food & Beverage Vouchers:**
  - **IHG Premier & IHG Business:** **$25 per calendar quarter** ($100/yr).
  - **IHG Premier Select:** **$75 per calendar quarter** ($300/yr).
  - Redeem at participating on-property IHG restaurants/bars billed to your card or room folio inside each quarter (Jan-Mar, Apr-Jun, Jul-Sep, Oct-Dec).
- **Annual Airline Statement Credit (through 12/31/2027):** **$100** (Premier / Business) or **$200** (Premier Select) triggered on a **$250+ direct airline flight purchase** per calendar year.
- **Expensify Credit (IHG Business only):** **$100 per calendar year** on direct Expensify billing.
- *(Note: $50 United TravelBank Cash remains active on IHG Premier Personal & Premier Select, and was removed from IHG Business.)*`,
      tips: [
        'IHG Airline Credit ($100 Premier/Biz, $200 Select) requires a $250+ direct airline flight purchase (through 12/31/2027)',
        'IHG Food & Beverage credits ($25/qtr or $75/qtr) reset every calendar quarter',
        'IHG Business added $100/yr Expensify credit and dropped $50 United TravelBank',
        'Premier & Business Anniversary Free Nights upgrade from 40k to 50k points starting 2027'
      ]
    },
    {
      title: 'How to Use Air Canada & British Airways Flight Credits',
      slug: 'air-canada-avios-flight-credits',
      description: 'Use Air Canada Aeroplan ($50 semi-annual) and British Airways ($600/yr Reward Flight) statement credits',
      category: 'Travel',
      content: `## Air Canada Aeroplan ($50 Jan-Jun + $50 Jul-Dec)

- Effective with the 2026 refresh ($195 fee), charge **$50+ directly with Air Canada** (\`aircanada.com\`, airfare, upgrades, or fees) in Jan-Jun and again in Jul-Dec for automatic $50 statement credits.

## British Airways ($600/yr Reward Flight Statement Credits)

- Receive up to **3 statement credits per calendar year** when paying taxes, fees, and carrier surcharges on **British Airways Avios reward flights** departing the U.S.:
  - **$100** per Economy / Premium Economy reward flight booking (max $300/yr)
  - **$200** per Business (Club World) / First reward flight booking (max $600/yr)
- Pay the reward-flight taxes/fees directly with your **British Airways Visa Signature** card.`,
      tips: [
        'Air Canada Aeroplan grants $50 Jan-Jun + $50 Jul-Dec on direct Air Canada purchases',
        'British Airways reimburses $100 (Econ/PE) or $200 (Biz/First) up to 3x/calendar year on reward flight taxes/fees',
        'Pay directly on aircanada.com or ba.com with the eligible Chase card'
      ]
    },
  ] as const satisfies readonly StaticBenefitUsageWay[];

const catalogSource: CatalogSource = {
  updatedAt: STATIC_CATALOG_UPDATED_AT,
  cards: predefinedCardsData,
  retiredBenefits: retiredBenefitsData,
  transitions: CATALOG_TRANSITION_MAP,
  usageWays: benefitUsageWays,
};

let lastResolvedCatalog: ResolvedCatalog | null = null;

/**
 * The Catalog in effect on `asOf` (UTC day, default today): expired benefits
 * retired, due issuer changes applied, handover successors activated. The raw
 * `predefinedCardsData` / `retiredBenefitsData` / `CATALOG_TRANSITION_MAP` /
 * `benefitUsageWays` exports are the authored source including future versions.
 */
export function resolveCatalogForDate(asOf: CatalogIsoDate = catalogDay(new Date())): ResolvedCatalog {
  if (lastResolvedCatalog?.asOf !== asOf) lastResolvedCatalog = projectCatalog(catalogSource, asOf);
  return lastResolvedCatalog;
}

// Public cards show the offer for new applicants. Wallets and sync also need
// the original definitions when a cardholder keeps them indefinitely.
export function accountBenefitsForCard(card: StaticPredefinedCard): readonly StaticPredefinedBenefit[] {
  if (!isBiltCard(card.catalogKey)) return card.benefits;
  const original: StaticPredefinedCard | undefined = predefinedCardsData.find(c => c.catalogKey === card.catalogKey);
  const legacy = original?.benefits.filter(b => b.sunsetScope === 'NEW_ACCOUNTS') ?? [];
  const current = card.benefits.filter(b => !b.sunsetScope);
  return [...current, ...legacy.map(({ sunsetAfter: _end, upcomingChanges, ...benefit }) =>
    current.some(b => b.balanceExpiry) ? benefit : { ...benefit, upcomingChanges })];
}

export function resolveAccountCatalogForDate(asOf?: CatalogIsoDate): ResolvedCatalog {
  const catalog = resolveCatalogForDate(asOf);
  return { ...catalog, cards: catalog.cards.map(card => ({ ...card, benefits: accountBenefitsForCard(card) })) };
}

export function calculateAnnualBenefitValue(
  maxAmount: number | null | undefined,
  frequency: StaticBenefitFrequency,
  fixedCycleDurationMonths?: number | null,
): number {
  if (!maxAmount) return 0;
  // YEARLY also represents multi-year credits. Seasonal rows shorter than a
  // year are separate definitions, so their values must not be multiplied.
  if (frequency === 'YEARLY' && fixedCycleDurationMonths && fixedCycleDurationMonths > 12) {
    return maxAmount * 12 / fixedCycleDurationMonths;
  }

  switch (frequency) {
    case 'WEEKLY':
      return maxAmount * 52;
    case 'MONTHLY':
      return maxAmount * 12;
    case 'QUARTERLY':
      return maxAmount * 4;
    case 'YEARLY':
    case 'ONE_TIME':
    default:
      return maxAmount;
  }
}

export function getFrequencyLabel(frequency: StaticBenefitFrequency): string {
  switch (frequency) {
    case 'WEEKLY': return 'Weekly';
    case 'MONTHLY': return 'Monthly';
    case 'QUARTERLY': return 'Quarterly';
    case 'YEARLY': return 'Yearly';
    case 'ONE_TIME': return 'One-time';
    default: return '';
  }
}

export function getPublicStaticCards(asOf?: CatalogIsoDate): PublicStaticCard[] {
  const catalog = resolveCatalogForDate(asOf);
  const usageWayBySlug = new Map(catalog.usageWays.map((way) => [way.slug, way]));
  return catalog.cards.map((card) => {
    const benefits = card.benefits
      .map((benefit) => {
        const usageWaySlug = inferBenefitUsageWaySlug({
          category: benefit.category,
          description: benefit.description,
          cardName: card.name,
        });
        const usageWay = usageWayBySlug.get(usageWaySlug);

        return {
          ...benefit,
          id: benefit.catalogKey,
          usageWay: usageWay ? { slug: usageWay.slug, title: usageWay.title } : null,
        };
      })
      .sort((a, b) => (b.maxAmount ?? 0) - (a.maxAmount ?? 0));

    const earnProfile = card.earnProfile ?? getCardEarnProfile(card.catalogKey);

    return {
      ...card,
      ...(earnProfile ? { earnProfile } : {}),
      id: card.catalogKey,
      benefits,
      updatedAt: catalog.version,
    };
  }).sort((a, b) => a.issuer.localeCompare(b.issuer) || a.name.localeCompare(b.name));
}

export function getPublicStaticCardByName(name: string, asOf?: CatalogIsoDate): PublicStaticCard | undefined {
  return getPublicStaticCards(asOf).find((card) => card.name === name);
}

export function getPublicStaticRelatedCards(card: PublicStaticCard, limit = 4, asOf?: CatalogIsoDate): PublicStaticCard[] {
  return getPublicStaticCards(asOf)
    .filter((candidate) => candidate.issuer === card.issuer && candidate.name !== card.name)
    .slice(0, limit);
}

export function getStaticSearchSuggestions(asOf?: CatalogIsoDate): string[] {
  const suggestions = new Set<string>();
  const cards = getPublicStaticCards(asOf);

  cards.forEach((card) => {
    suggestions.add(card.issuer);
    card.benefits.forEach((benefit) => suggestions.add(benefit.category));
  });

  ['amex', 'travel', 'dining', 'business', 'uber', 'entertainment', 'credit', 'no annual fee', 'cashback', 'hotels', 'airlines', 'restaurants'].forEach((term) => suggestions.add(term));

  return Array.from(suggestions).sort();
}
