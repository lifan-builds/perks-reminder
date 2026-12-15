// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.

export const SPEND_CATEGORIES = [
  'dining',
  'groceries',
  'gas_ev',
  'transit',
  'flights',
  'hotels',
  'travel_portal',
  'travel_general',
  'streaming',
  'drugstores',
  'online_retail',
  'wholesale_clubs',
  'rent_mortgage',
  'office_telecom',
  'utilities',
  'entertainment',
  'apple_pay_mobile',
  'other',
] as const;

export type SpendCategory = (typeof SPEND_CATEGORIES)[number];

export const CARD_NETWORKS = ['visa', 'mastercard', 'amex', 'discover'] as const;
export type CardNetwork = (typeof CARD_NETWORKS)[number];

export const REWARD_CURRENCIES = [
  'cashback',
  'chase_ur',
  'amex_mr',
  'citi_typ',
  'c1_miles',
  'wf_points',
  'bilt_points',
  'hyatt_points',
  'marriott_points',
  'hilton_points',
  'ihg_points',
  'alaska_atmos',
  'aa_miles',
  'ua_miles',
  'delta_miles',
  'southwest_points',
  'usb_points',
] as const;

export type RewardCurrency = (typeof REWARD_CURRENCIES)[number];

export type ValuationMode = 'points' | 'cashback';

export type EarnChannelConstraint = 'portal' | 'apple_pay' | 'paypal' | 'us_only' | 'direct';

export interface EarnCap {
  amountUsd: number;
  period: 'monthly' | 'quarterly' | 'yearly' | 'billing_cycle';
  scope: 'category' | 'combined_bonus';
  capUnit?: 'spend_usd' | 'reward_usd';
  fallbackRate: number;
}

export interface EarnRateRule {
  category: SpendCategory;
  rate: number;
  isRotating?: boolean;
  isSelectable?: boolean;
  merchantWhitelist?: readonly string[];
  channelConstraint?: EarnChannelConstraint;
  cap?: EarnCap;
  note?: string;
}

export interface OpenedDateFtfCutoff {
  /** ISO YYYY-MM-DD date from which `ftfOnOrAfterPct` applies to newly opened accounts. */
  cutoffDate: string;
  ftfBeforePct: number;
  ftfOnOrAfterPct: number;
}

export interface CardEarnProfile {
  network: CardNetwork;
  rewardCurrency: RewardCurrency;
  rateType: 'cashback' | 'points';
  baseRate: number;
  baseCap?: EarnCap;
  baseNote?: string;
  foreignTransactionFeePct: number;
  ftfNote?: string;
  ftfOpenedDateCutoff?: OpenedDateFtfCutoff;
  relationshipBoostMax?: number;
  /** True if the card's base/boosted earn rules explicitly exclude tax payments (e.g. U.S. Bank Smartly). */
  excludesTaxPayments?: boolean;
  rules: readonly EarnRateRule[];
  lastVerifiedAt: string;
}

/**
 * Conservative default point valuations (cents per point) in `points` mode.
 * Intentionally avoids inflated blog valuations while correcting low-value hotel
 * currencies (e.g. Hilton 5x = 2.5% rather than misranking above 3% cash back).
 */
export const DEFAULT_POINTS_CPP: Readonly<Record<RewardCurrency, number>> = {
  cashback: 1.0,
  bilt_points: 1.8,
  hyatt_points: 1.8,
  chase_ur: 1.5,
  amex_mr: 1.5,
  citi_typ: 1.5,
  c1_miles: 1.5,
  alaska_atmos: 1.5,
  wf_points: 1.4,
  aa_miles: 1.4,
  usb_points: 1.4,
  ua_miles: 1.3,
  southwest_points: 1.3,
  delta_miles: 1.1,
  marriott_points: 0.7,
  hilton_points: 0.5,
  ihg_points: 0.5,
};

/**
 * Pure cash-floor redemption valuations (cents per point) in `cashback` mode.
 */
export const DEFAULT_CASHBACK_CPP: Readonly<Record<RewardCurrency, number>> = {
  cashback: 1.0,
  bilt_points: 1.0,
  hyatt_points: 1.0,
  chase_ur: 1.0,
  amex_mr: 0.6,
  citi_typ: 1.0,
  c1_miles: 1.0,
  alaska_atmos: 1.0,
  wf_points: 1.0,
  aa_miles: 1.0,
  usb_points: 1.0,
  ua_miles: 1.0,
  southwest_points: 1.0,
  delta_miles: 1.0,
  marriott_points: 0.5,
  hilton_points: 0.4,
  ihg_points: 0.4,
};

export function getEffectiveCpp(
  currency: RewardCurrency,
  mode: ValuationMode = 'points',
  cppOverrides?: Readonly<Record<string, number>>,
): number {
  const override = cppOverrides?.[currency];
  if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
    return override;
  }
  return mode === 'cashback' ? DEFAULT_CASHBACK_CPP[currency] : DEFAULT_POINTS_CPP[currency];
}

const VERIFIED = '2026-12-15';

export const CARD_EARN_PROFILES: Readonly<Record<string, CardEarnProfile>> = {
  // ===========================================================================
  // TIER 1 NEW CARDS (18)
  // ===========================================================================
  'card:hilton-honors-american-express-card': {
    network: 'amex',
    rewardCurrency: 'hilton_points',
    rateType: 'points',
    baseRate: 3,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'hotels', rate: 7, merchantWhitelist: ['hilton'], note: '7x at participating Hilton properties' },
      { category: 'dining', rate: 5, channelConstraint: 'us_only', note: '5x at U.S. restaurants' },
      { category: 'groceries', rate: 5, channelConstraint: 'us_only', note: '5x at U.S. supermarkets' },
      { category: 'gas_ev', rate: 5, channelConstraint: 'us_only', note: '5x at U.S. gas stations' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:wf-premier-autograph': {
    network: 'visa',
    rewardCurrency: 'wf_points',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'hotels', rate: 5, note: '5x on hotels' },
      { category: 'flights', rate: 4, note: '4x on airlines' },
      { category: 'travel_general', rate: 3, note: '3x on other travel' },
      { category: 'dining', rate: 3, note: '3x on restaurants' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:freedom-unlimited': {
    network: 'visa',
    rewardCurrency: 'chase_ur',
    rateType: 'points',
    baseRate: 1.5,
    foreignTransactionFeePct: 3,
    rules: [
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5% on travel purchased through Chase Travel' },
      { category: 'dining', rate: 3, note: '3% on dining including takeout and eligible delivery' },
      { category: 'drugstores', rate: 3, note: '3% at drugstores' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:ink-business-cash': {
    network: 'visa',
    rewardCurrency: 'chase_ur',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 3,
    rules: [
      {
        category: 'office_telecom',
        rate: 5,
        cap: { amountUsd: 25000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '5% at office supply stores & internet/cable/phone services (first $25k/yr combined)',
      },
      {
        category: 'gas_ev',
        rate: 2,
        cap: { amountUsd: 25000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '2% at gas stations (first $25k/yr combined with restaurants)',
      },
      {
        category: 'dining',
        rate: 2,
        cap: { amountUsd: 25000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '2% at restaurants (first $25k/yr combined with gas stations)',
      },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:ink-business-unlimited': {
    network: 'visa',
    rewardCurrency: 'chase_ur',
    rateType: 'points',
    baseRate: 1.5,
    foreignTransactionFeePct: 3,
    rules: [],
    lastVerifiedAt: VERIFIED,
  },
  'card:prime-visa': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1,
    baseNote: 'Requires an eligible Amazon Prime membership for 5% rate.',
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'online_retail', rate: 5, merchantWhitelist: ['amazon'], note: '5% back at Amazon.com with eligible Prime membership' },
      { category: 'groceries', rate: 5, merchantWhitelist: ['whole_foods', 'amazon_fresh'], note: '5% back at Whole Foods Market & Amazon Fresh' },
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5% back on Chase Travel purchases' },
      { category: 'dining', rate: 2, note: '2% back at restaurants' },
      { category: 'gas_ev', rate: 2, note: '2% back at gas stations' },
      { category: 'transit', rate: 2, note: '2% back on local transit & commuting including rideshare' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:american-express-blue-business-plus-card': {
    network: 'amex',
    rewardCurrency: 'amex_mr',
    rateType: 'points',
    baseRate: 2,
    baseCap: { amountUsd: 50000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
    baseNote: '2x Membership Rewards on all purchases up to $50,000/calendar year, then 1x.',
    foreignTransactionFeePct: 2.7,
    rules: [],
    lastVerifiedAt: VERIFIED,
  },
  'card:citi-double-cash': {
    network: 'mastercard',
    rewardCurrency: 'citi_typ',
    rateType: 'points',
    baseRate: 2,
    baseNote: '2% (1% when you buy + 1% as you pay); converts to ThankYou Points.',
    foreignTransactionFeePct: 3,
    rules: [
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5% total on hotels, car rentals & attractions booked via Citi Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:capital-one-savor': {
    network: 'mastercard',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1,
    baseNote: 'Cashback can be moved 1:1 to Capital One Miles when paired with Venture / Venture X.',
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'dining', rate: 3, note: '3% on dining worldwide' },
      { category: 'groceries', rate: 3, note: '3% at grocery stores worldwide (excludes superstores like Walmart & Target)' },
      { category: 'entertainment', rate: 3, note: '3% on entertainment' },
      { category: 'streaming', rate: 3, note: '3% on popular streaming services' },
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5% on hotels, vacation rentals & rental cars via Capital One Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:wf-active-cash': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 2,
    baseNote: 'Unlimited 2% cash rewards; Visa accepted at Costco.',
    foreignTransactionFeePct: 3,
    rules: [],
    lastVerifiedAt: VERIFIED,
  },
  'card:wf-autograph': {
    network: 'visa',
    rewardCurrency: 'wf_points',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'dining', rate: 3, note: '3x on restaurants' },
      { category: 'flights', rate: 3, note: '3x on travel (airfare)' },
      { category: 'hotels', rate: 3, note: '3x on travel (hotels)' },
      { category: 'travel_general', rate: 3, note: '3x on travel' },
      { category: 'gas_ev', rate: 3, note: '3x on gas stations & EV charging' },
      { category: 'transit', rate: 3, note: '3x on transit (subways, rideshares, parking, tolls)' },
      { category: 'streaming', rate: 3, note: '3x on popular streaming services' },
      { category: 'office_telecom', rate: 3, note: '3x on phone plans' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:bofa-customized-cash-rewards': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1,
    foreignTransactionFeePct: 3,
    relationshipBoostMax: 1.75,
    baseNote: 'BofA Rewards (transitioning from Preferred Rewards in May 2026) can boost rates up to 1.75x (5.25% / 3.5%).',
    rules: [
      {
        category: 'online_retail',
        rate: 3,
        isSelectable: true,
        cap: { amountUsd: 2500, period: 'quarterly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '3% choice category (online shopping/cable/internet/phone/streaming) — $2,500/qtr combined with 2%',
      },
      {
        category: 'dining',
        rate: 3,
        isSelectable: true,
        cap: { amountUsd: 2500, period: 'quarterly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '3% choice category (dining) — $2,500/qtr combined with 2%',
      },
      {
        category: 'gas_ev',
        rate: 3,
        isSelectable: true,
        cap: { amountUsd: 2500, period: 'quarterly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '3% choice category (gas & EV charging) — $2,500/qtr combined with 2%',
      },
      {
        category: 'travel_general',
        rate: 3,
        isSelectable: true,
        cap: { amountUsd: 2500, period: 'quarterly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '3% choice category (travel) — $2,500/qtr combined with 2%',
      },
      {
        category: 'drugstores',
        rate: 3,
        isSelectable: true,
        cap: { amountUsd: 2500, period: 'quarterly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '3% choice category (drug stores & pharmacies) — $2,500/qtr combined with 2%',
      },
      {
        category: 'groceries',
        rate: 2,
        cap: { amountUsd: 2500, period: 'quarterly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '2% at grocery stores ($2,500/qtr combined with 3% & wholesale clubs)',
      },
      {
        category: 'wholesale_clubs',
        rate: 2,
        cap: { amountUsd: 2500, period: 'quarterly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '2% at wholesale clubs including Costco ($2,500/qtr combined)',
      },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:bofa-unlimited-cash-rewards': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1.5,
    foreignTransactionFeePct: 3,
    relationshipBoostMax: 1.75,
    baseNote: 'Unlimited 1.5% cash back; BofA Rewards boosts up to 2.625% (1.75x).',
    rules: [],
    lastVerifiedAt: VERIFIED,
  },
  'card:usbank-cash-plus': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1,
    foreignTransactionFeePct: 3,
    baseNote: 'As of 2025-04-14, discount stores/supercenters/wholesale clubs (Walmart, Target, Costco) are excluded from grocery/gas bonus.',
    rules: [
      {
        category: 'utilities',
        rate: 5,
        isSelectable: true,
        cap: { amountUsd: 2000, period: 'quarterly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '5% selectable category: Home Utilities ($2,000/qtr combined across two 5% categories)',
      },
      {
        category: 'streaming',
        rate: 5,
        isSelectable: true,
        cap: { amountUsd: 2000, period: 'quarterly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '5% selectable category: TV, Internet & Streaming ($2,000/qtr combined)',
      },
      {
        category: 'office_telecom',
        rate: 5,
        isSelectable: true,
        cap: { amountUsd: 2000, period: 'quarterly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '5% selectable category: Cell Phone Providers ($2,000/qtr combined)',
      },
      {
        category: 'dining',
        rate: 5,
        isSelectable: true,
        cap: { amountUsd: 2000, period: 'quarterly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '5% selectable category: Fast Food ($2,000/qtr combined)',
      },
      {
        category: 'groceries',
        rate: 2,
        isSelectable: true,
        note: '2% selectable everyday category: Grocery Stores (excludes Walmart/Target/wholesale clubs)',
      },
      {
        category: 'gas_ev',
        rate: 2,
        isSelectable: true,
        note: '2% selectable everyday category: Gas Stations & EV Charging',
      },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:usbank-altitude-go': {
    network: 'visa',
    rewardCurrency: 'usb_points',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    baseNote: 'Points expire after 12 billing cycles of inactivity (2025-04-14 update).',
    rules: [
      {
        category: 'dining',
        rate: 4,
        cap: { amountUsd: 2000, period: 'quarterly', scope: 'category', fallbackRate: 1 },
        note: '4x on dining, takeout & delivery up to $2,000/quarter (2025-04-14 cap)',
      },
      { category: 'groceries', rate: 2, note: '2x at grocery stores & grocery delivery' },
      { category: 'gas_ev', rate: 2, note: '2x at gas stations & EV charging' },
      { category: 'streaming', rate: 2, note: '2x on streaming services' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:robinhood-gold': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 3,
    baseNote: '3% back when redeemed to Robinhood brokerage (2.1% statement credit); requires $50/yr Robinhood Gold membership.',
    foreignTransactionFeePct: 3,
    ftfNote: '3% FTF for accounts opened on or after 2026-07-01; grandfathered 0% FTF for accounts opened before 2026-07-01.',
    ftfOpenedDateCutoff: {
      cutoffDate: '2026-07-01',
      ftfBeforePct: 0,
      ftfOnOrAfterPct: 3,
    },
    rules: [
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5% back on travel booked through Robinhood Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:fidelity-rewards-visa': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 2,
    baseNote: 'Unlimited 2% back into an eligible Fidelity account; 0% FTF & Visa (Costco-friendly).',
    foreignTransactionFeePct: 0,
    rules: [],
    lastVerifiedAt: VERIFIED,
  },
  'card:apple-card': {
    network: 'mastercard',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1,
    baseNote: '2% on all Apple Pay purchases; 1% with physical titanium card. Issuer transitioning from Goldman Sachs to Chase.',
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'online_retail', rate: 3, merchantWhitelist: ['apple'], note: '3% Daily Cash directly at Apple' },
      { category: 'drugstores', rate: 3, merchantWhitelist: ['walgreens'], channelConstraint: 'apple_pay', note: '3% at Walgreens via Apple Pay' },
      { category: 'transit', rate: 3, merchantWhitelist: ['uber'], channelConstraint: 'apple_pay', note: '3% on Uber & Uber Eats via Apple Pay' },
      { category: 'gas_ev', rate: 3, merchantWhitelist: ['exxon', 'mobil'], channelConstraint: 'apple_pay', note: '3% at Exxon & Mobil via Apple Pay' },
      { category: 'apple_pay_mobile', rate: 2, channelConstraint: 'apple_pay', note: '2% Daily Cash on every Apple Pay purchase' },
    ],
    lastVerifiedAt: VERIFIED,
  },

  // ===========================================================================
  // TIER 2 NEW CARDS (14)
  // ===========================================================================
  'card:chase-freedom-og': {
    network: 'visa',
    rewardCurrency: 'chase_ur',
    rateType: 'points',
    baseRate: 1,
    baseNote: 'Discontinued Visa version of Freedom; earns 5% in quarterly rotating categories (up to $1,500/qtr) and works at Costco.',
    foreignTransactionFeePct: 3,
    rules: [],
    lastVerifiedAt: VERIFIED,
  },
  'card:united-gateway': {
    network: 'visa',
    rewardCurrency: 'ua_miles',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'flights', rate: 2, merchantWhitelist: ['united'], note: '2x on United purchases' },
      { category: 'gas_ev', rate: 2, note: '2x at gas stations' },
      { category: 'transit', rate: 2, note: '2x on local transit & commuting' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:marriott-bold': {
    network: 'visa',
    rewardCurrency: 'marriott_points',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'hotels', rate: 3, merchantWhitelist: ['marriott'], note: '3x at participating Marriott Bonvoy hotels' },
      { category: 'groceries', rate: 2, note: '2x at grocery stores' },
      { category: 'transit', rate: 2, note: '2x on rideshare & select food delivery' },
      { category: 'streaming', rate: 2, note: '2x on select streaming services' },
      { category: 'office_telecom', rate: 2, note: '2x on internet, cable & phone services' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:ihg-traveler': {
    network: 'mastercard',
    rewardCurrency: 'ihg_points',
    rateType: 'points',
    baseRate: 2,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'hotels', rate: 5, merchantWhitelist: ['ihg'], note: '5x at IHG Hotels & Resorts' },
      { category: 'dining', rate: 3, note: '3x on dining' },
      { category: 'utilities', rate: 3, note: '3x on utilities & monthly bills' },
      { category: 'streaming', rate: 3, note: '3x on select streaming services' },
      { category: 'gas_ev', rate: 3, note: '3x at gas stations' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:delta-skymiles-blue-american-express-card': {
    network: 'amex',
    rewardCurrency: 'delta_miles',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'flights', rate: 2, merchantWhitelist: ['delta'], note: '2x on Delta purchases' },
      { category: 'dining', rate: 2, note: '2x at restaurants worldwide' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:capital-one-venture-one': {
    network: 'mastercard',
    rewardCurrency: 'c1_miles',
    rateType: 'points',
    baseRate: 1.25,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5x on hotels & rental cars via Capital One Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:american-express-blue-business-cash-card': {
    network: 'amex',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 2,
    baseCap: { amountUsd: 50000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
    baseNote: '2% cash back on all eligible purchases up to $50,000/calendar year, then 1%.',
    foreignTransactionFeePct: 2.7,
    rules: [],
    lastVerifiedAt: VERIFIED,
  },
  'card:capital-one-quicksilver': {
    network: 'mastercard',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1.5,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5% on hotels, vacation rentals & rental cars via Capital One Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:bofa-travel-rewards': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1.5,
    foreignTransactionFeePct: 0,
    relationshipBoostMax: 1.75,
    baseNote: '1.5x points (up to 2.625% with BofA Rewards) with 0% FTF.',
    rules: [],
    lastVerifiedAt: VERIFIED,
  },
  'card:aaa-daily-advantage': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      {
        category: 'groceries',
        rate: 5,
        cap: { amountUsd: 500, period: 'yearly', scope: 'combined_bonus', capUnit: 'reward_usd', fallbackRate: 1 },
        note: '5% on grocery stores ($500 combined cash back/yr cap across grocery, wholesale clubs & gas)',
      },
      {
        category: 'wholesale_clubs',
        rate: 3,
        cap: { amountUsd: 500, period: 'yearly', scope: 'combined_bonus', capUnit: 'reward_usd', fallbackRate: 1 },
        note: '3% at wholesale clubs including Costco ($500 combined cash back/yr cap)',
      },
      {
        category: 'gas_ev',
        rate: 3,
        cap: { amountUsd: 500, period: 'yearly', scope: 'combined_bonus', capUnit: 'reward_usd', fallbackRate: 1 },
        note: '3% on gas & EV charging ($500 combined cash back/yr cap)',
      },
      { category: 'streaming', rate: 3, note: '3% on streaming services' },
      { category: 'drugstores', rate: 3, note: '3% at pharmacies' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:paypal-cashback-mastercard': {
    network: 'mastercard',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1.5,
    foreignTransactionFeePct: 3,
    rules: [
      { category: 'online_retail', rate: 3, channelConstraint: 'paypal', note: '3% when checking out with PayPal' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:wf-attune': {
    network: 'mastercard',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1,
    foreignTransactionFeePct: 3,
    rules: [
      { category: 'entertainment', rate: 4, note: '4% on sports, recreation, entertainment, self-care & pet supplies' },
      { category: 'transit', rate: 4, note: '4% on public transit & passenger railways' },
      { category: 'gas_ev', rate: 4, note: '4% on EV charging stations (excludes standard gas pumps)' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:sofi-unlimited-2': {
    network: 'mastercard',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 2,
    baseNote: 'Unlimited 2% cash back (2.2% with SoFi Plus direct deposit).',
    foreignTransactionFeePct: 0,
    rules: [],
    lastVerifiedAt: VERIFIED,
  },
  'card:usbank-smartly-visa': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 2,
    foreignTransactionFeePct: 3,
    relationshipBoostMax: 2.0,
    excludesTaxPayments: true,
    baseNote: '2% base (up to 4% with qualifying U.S. Bank balances; 2025-2026 terms tighten 30-day deposit rules and exclude tax, insurance, education & B2B payments).',
    rules: [],
    lastVerifiedAt: VERIFIED,
  },

  // ===========================================================================
  // TOP 35 EXISTING HIGH-FREQUENCY CARDS (TOTAL = 67 PROFILED CARDS)
  // ===========================================================================
  'card:american-express-gold-card': {
    network: 'amex',
    rewardCurrency: 'amex_mr',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      {
        category: 'dining',
        rate: 4,
        cap: { amountUsd: 50000, period: 'yearly', scope: 'category', fallbackRate: 1 },
        note: '4x at restaurants worldwide (up to $50k/yr)',
      },
      {
        category: 'groceries',
        rate: 4,
        channelConstraint: 'us_only',
        cap: { amountUsd: 25000, period: 'yearly', scope: 'category', fallbackRate: 1 },
        note: '4x at U.S. supermarkets (up to $25k/yr; 1x outside the U.S.)',
      },
      { category: 'flights', rate: 3, channelConstraint: 'direct', note: '3x on flights booked directly with airlines or Amex Travel' },
      { category: 'travel_portal', rate: 2, channelConstraint: 'portal', note: '2x on prepaid travel via Amex Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:american-express-platinum-card': {
    network: 'amex',
    rewardCurrency: 'amex_mr',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      {
        category: 'flights',
        rate: 5,
        channelConstraint: 'direct',
        cap: { amountUsd: 500000, period: 'yearly', scope: 'category', fallbackRate: 1 },
        note: '5x on flights booked directly with airlines or via Amex Travel (up to $500k/yr)',
      },
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5x on prepaid hotels via Amex Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:american-express-platinum-card-charles-schwab': {
    network: 'amex',
    rewardCurrency: 'amex_mr',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      {
        category: 'flights',
        rate: 5,
        channelConstraint: 'direct',
        cap: { amountUsd: 500000, period: 'yearly', scope: 'category', fallbackRate: 1 },
        note: '5x on flights booked directly with airlines or via Amex Travel (up to $500k/yr)',
      },
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5x on prepaid hotels via Amex Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:american-express-business-platinum-card': {
    network: 'amex',
    rewardCurrency: 'amex_mr',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    baseNote: '2x on eligible purchases of $5,000+ and select U.S. business categories (up to $2M/yr).',
    rules: [
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5x on flights & prepaid hotels via Amex Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:american-express-business-gold-card': {
    network: 'amex',
    rewardCurrency: 'amex_mr',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      {
        category: 'dining',
        rate: 4,
        isSelectable: true,
        channelConstraint: 'us_only',
        cap: { amountUsd: 150000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '4x on top 2 eligible U.S. categories (up to $150k/yr combined)',
      },
      {
        category: 'gas_ev',
        rate: 4,
        isSelectable: true,
        channelConstraint: 'us_only',
        cap: { amountUsd: 150000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '4x on top 2 eligible U.S. categories (up to $150k/yr combined)',
      },
      {
        category: 'transit',
        rate: 4,
        isSelectable: true,
        cap: { amountUsd: 150000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '4x on top 2 eligible categories including transit (up to $150k/yr combined)',
      },
      { category: 'travel_portal', rate: 3, channelConstraint: 'portal', note: '3x on flights & prepaid hotels via Amex Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:american-express-green-card': {
    network: 'amex',
    rewardCurrency: 'amex_mr',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'dining', rate: 3, note: '3x at restaurants worldwide' },
      { category: 'flights', rate: 3, note: '3x on travel' },
      { category: 'hotels', rate: 3, note: '3x on travel' },
      { category: 'travel_general', rate: 3, note: '3x on travel' },
      { category: 'transit', rate: 3, note: '3x on transit worldwide' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:blue-cash-everyday-card': {
    network: 'amex',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1,
    foreignTransactionFeePct: 2.7,
    rules: [
      {
        category: 'groceries',
        rate: 3,
        channelConstraint: 'us_only',
        cap: { amountUsd: 6000, period: 'yearly', scope: 'category', fallbackRate: 1 },
        note: '3% at U.S. supermarkets (up to $6k/yr)',
      },
      {
        category: 'online_retail',
        rate: 3,
        channelConstraint: 'us_only',
        cap: { amountUsd: 6000, period: 'yearly', scope: 'category', fallbackRate: 1 },
        note: '3% on U.S. online retail purchases (up to $6k/yr)',
      },
      {
        category: 'gas_ev',
        rate: 3,
        channelConstraint: 'us_only',
        cap: { amountUsd: 6000, period: 'yearly', scope: 'category', fallbackRate: 1 },
        note: '3% at U.S. gas stations (up to $6k/yr)',
      },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:blue-cash-preferred-card': {
    network: 'amex',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1,
    foreignTransactionFeePct: 2.7,
    rules: [
      {
        category: 'groceries',
        rate: 6,
        channelConstraint: 'us_only',
        cap: { amountUsd: 6000, period: 'yearly', scope: 'category', fallbackRate: 1 },
        note: '6% at U.S. supermarkets (up to $6k/yr)',
      },
      { category: 'streaming', rate: 6, channelConstraint: 'us_only', note: '6% on select U.S. streaming subscriptions' },
      { category: 'gas_ev', rate: 3, channelConstraint: 'us_only', note: '3% at U.S. gas stations' },
      { category: 'transit', rate: 3, note: '3% on transit (taxis, rideshare, parking, tolls, trains)' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:hilton-honors-american-express-aspire-card': {
    network: 'amex',
    rewardCurrency: 'hilton_points',
    rateType: 'points',
    baseRate: 3,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'hotels', rate: 14, merchantWhitelist: ['hilton'], note: '14x at Hilton properties' },
      { category: 'flights', rate: 7, channelConstraint: 'direct', note: '7x on direct flights' },
      { category: 'dining', rate: 7, channelConstraint: 'us_only', note: '7x at U.S. restaurants' },
      { category: 'travel_general', rate: 7, note: '7x on select car rentals' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:hilton-honors-american-express-surpass-card': {
    network: 'amex',
    rewardCurrency: 'hilton_points',
    rateType: 'points',
    baseRate: 3,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'hotels', rate: 12, merchantWhitelist: ['hilton'], note: '12x at Hilton properties' },
      { category: 'dining', rate: 6, channelConstraint: 'us_only', note: '6x at U.S. restaurants' },
      { category: 'groceries', rate: 6, channelConstraint: 'us_only', note: '6x at U.S. supermarkets' },
      { category: 'gas_ev', rate: 6, channelConstraint: 'us_only', note: '6x at U.S. gas stations' },
      { category: 'online_retail', rate: 4, channelConstraint: 'us_only', note: '4x on U.S. online retail' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:csr': {
    network: 'visa',
    rewardCurrency: 'chase_ur',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 8, channelConstraint: 'portal', note: '8x on Chase Travel purchases' },
      { category: 'flights', rate: 4, channelConstraint: 'direct', note: '4x on flights booked direct' },
      { category: 'hotels', rate: 4, channelConstraint: 'direct', note: '4x on hotels booked direct' },
      { category: 'dining', rate: 3, note: '3x on dining worldwide' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:csp': {
    network: 'visa',
    rewardCurrency: 'chase_ur',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5x on travel purchased through Chase Travel' },
      { category: 'dining', rate: 3, note: '3x on dining worldwide' },
      { category: 'streaming', rate: 3, note: '3x on select streaming services' },
      { category: 'groceries', rate: 3, note: '3x on online grocery purchases (excludes Target, Walmart & wholesale clubs)' },
      { category: 'flights', rate: 2, note: '2x on other travel' },
      { category: 'hotels', rate: 2, note: '2x on other travel' },
      { category: 'travel_general', rate: 2, note: '2x on other travel' },
      { category: 'transit', rate: 2, note: '2x on transit' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:sapphire-reserve-business': {
    network: 'visa',
    rewardCurrency: 'chase_ur',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 8, channelConstraint: 'portal', note: '8x on Chase Travel purchases' },
      { category: 'flights', rate: 4, channelConstraint: 'direct', note: '4x on direct flights' },
      { category: 'hotels', rate: 4, channelConstraint: 'direct', note: '4x on direct hotels' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:ink-business-preferred': {
    network: 'visa',
    rewardCurrency: 'chase_ur',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      {
        category: 'travel_general',
        rate: 3,
        cap: { amountUsd: 150000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '3x on travel, shipping, internet/cable/phone & social/search ads (first $150k/yr combined)',
      },
      {
        category: 'flights',
        rate: 3,
        cap: { amountUsd: 150000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '3x on travel (first $150k/yr combined)',
      },
      {
        category: 'hotels',
        rate: 3,
        cap: { amountUsd: 150000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '3x on travel (first $150k/yr combined)',
      },
      {
        category: 'transit',
        rate: 3,
        cap: { amountUsd: 150000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '3x on transit/travel (first $150k/yr combined)',
      },
      {
        category: 'office_telecom',
        rate: 3,
        cap: { amountUsd: 150000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '3x on internet, cable & phone services (first $150k/yr combined)',
      },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:freedom-flex': {
    network: 'mastercard',
    rewardCurrency: 'chase_ur',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 3,
    rules: [
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5% on travel through Chase Travel' },
      { category: 'dining', rate: 3, note: '3% on dining' },
      { category: 'drugstores', rate: 3, note: '3% at drugstores' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:world-of-hyatt': {
    network: 'visa',
    rewardCurrency: 'hyatt_points',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'hotels', rate: 4, merchantWhitelist: ['hyatt'], note: '4x bonus points at Hyatt hotels' },
      { category: 'dining', rate: 2, note: '2x at restaurants' },
      { category: 'flights', rate: 2, channelConstraint: 'direct', note: '2x on airline tickets purchased directly' },
      { category: 'transit', rate: 2, note: '2x on local transit & commuting' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:citi-strata-premier': {
    network: 'mastercard',
    rewardCurrency: 'citi_typ',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 10, channelConstraint: 'portal', note: '10x on hotels, car rentals & attractions via Citi Travel' },
      { category: 'flights', rate: 3, note: '3x on air travel' },
      { category: 'hotels', rate: 3, note: '3x on hotels' },
      { category: 'dining', rate: 3, note: '3x at restaurants' },
      { category: 'groceries', rate: 3, note: '3x at supermarkets worldwide' },
      { category: 'gas_ev', rate: 3, note: '3x at gas stations & EV charging' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:citi-strata-elite': {
    network: 'mastercard',
    rewardCurrency: 'citi_typ',
    rateType: 'points',
    baseRate: 1.5,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 12, channelConstraint: 'portal', note: '12x on hotels, car rentals & attractions via Citi Travel' },
      { category: 'dining', rate: 3, note: '3x on restaurants (6x during Fri/Sat Citi Nights 6pm–6am ET)' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:citi-strata': {
    network: 'mastercard',
    rewardCurrency: 'citi_typ',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 3,
    rules: [
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5x on hotels, car rentals & attractions via Citi Travel' },
      { category: 'groceries', rate: 3, note: '3x at supermarkets' },
      { category: 'gas_ev', rate: 3, note: '3x on select transit, gas & EV charging' },
      { category: 'transit', rate: 3, note: '3x on select transit' },
      { category: 'streaming', rate: 3, isSelectable: true, note: '3x self-select category (select streaming)' },
      { category: 'entertainment', rate: 3, isSelectable: true, note: '3x self-select category (live entertainment)' },
      { category: 'dining', rate: 2, note: '2x at restaurants' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:citi-custom-cash': {
    network: 'mastercard',
    rewardCurrency: 'citi_typ',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 3,
    rules: [
      { category: 'dining', rate: 5, isSelectable: true, cap: { amountUsd: 500, period: 'billing_cycle', scope: 'category', fallbackRate: 1 }, note: '5% on top eligible spend category up to $500/billing cycle' },
      { category: 'groceries', rate: 5, isSelectable: true, cap: { amountUsd: 500, period: 'billing_cycle', scope: 'category', fallbackRate: 1 }, note: '5% on top eligible spend category up to $500/billing cycle' },
      { category: 'gas_ev', rate: 5, isSelectable: true, cap: { amountUsd: 500, period: 'billing_cycle', scope: 'category', fallbackRate: 1 }, note: '5% on top eligible spend category up to $500/billing cycle' },
      { category: 'transit', rate: 5, isSelectable: true, cap: { amountUsd: 500, period: 'billing_cycle', scope: 'category', fallbackRate: 1 }, note: '5% on top eligible spend category up to $500/billing cycle' },
      { category: 'travel_general', rate: 5, isSelectable: true, cap: { amountUsd: 500, period: 'billing_cycle', scope: 'category', fallbackRate: 1 }, note: '5% on top eligible spend category up to $500/billing cycle' },
      { category: 'streaming', rate: 5, isSelectable: true, cap: { amountUsd: 500, period: 'billing_cycle', scope: 'category', fallbackRate: 1 }, note: '5% on top eligible spend category up to $500/billing cycle' },
      { category: 'drugstores', rate: 5, isSelectable: true, cap: { amountUsd: 500, period: 'billing_cycle', scope: 'category', fallbackRate: 1 }, note: '5% on top eligible spend category up to $500/billing cycle' },
      { category: 'entertainment', rate: 5, isSelectable: true, cap: { amountUsd: 500, period: 'billing_cycle', scope: 'category', fallbackRate: 1 }, note: '5% on top eligible spend category up to $500/billing cycle' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:costco-anywhere-visa': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      {
        category: 'gas_ev',
        rate: 5,
        merchantWhitelist: ['costco'],
        cap: { amountUsd: 7000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '5% on gas at Costco (first $7k/yr combined with other gas & EV charging)',
      },
      {
        category: 'gas_ev',
        rate: 4,
        cap: { amountUsd: 7000, period: 'yearly', scope: 'combined_bonus', fallbackRate: 1 },
        note: '4% on other eligible gas & EV charging (first $7k/yr combined)',
      },
      { category: 'dining', rate: 3, note: '3% on restaurants worldwide' },
      { category: 'flights', rate: 3, note: '3% on eligible travel worldwide' },
      { category: 'hotels', rate: 3, note: '3% on eligible travel worldwide' },
      { category: 'travel_general', rate: 3, note: '3% on eligible travel worldwide' },
      { category: 'wholesale_clubs', rate: 2, merchantWhitelist: ['costco'], note: '2% on all purchases from Costco & Costco.com' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:venture-x': {
    network: 'visa',
    rewardCurrency: 'c1_miles',
    rateType: 'points',
    baseRate: 2,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 10, channelConstraint: 'portal', note: '10x on hotels & rental cars (5x on flights) via Capital One Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:venture-x-business': {
    network: 'mastercard',
    rewardCurrency: 'c1_miles',
    rateType: 'points',
    baseRate: 2,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 10, channelConstraint: 'portal', note: '10x on hotels & rental cars (5x on flights) via Capital One Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:venture-rewards': {
    network: 'mastercard',
    rewardCurrency: 'c1_miles',
    rateType: 'points',
    baseRate: 2,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5x on hotels, vacation rentals & rental cars via Capital One Travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:discover-it': {
    network: 'discover',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    baseNote: '5% on quarterly rotating categories up to $1,500/quarter (activation required).',
    rules: [],
    lastVerifiedAt: VERIFIED,
  },
  'card:usbank-altitude-reserve': {
    network: 'visa',
    rewardCurrency: 'usb_points',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5x on prepaid hotels & car rentals in Altitude Rewards Center' },
      { category: 'apple_pay_mobile', rate: 3, channelConstraint: 'apple_pay', note: '3x on mobile wallet purchases (Apple Pay / Google Pay / Samsung Pay)' },
      { category: 'flights', rate: 3, note: '3x on eligible travel' },
      { category: 'hotels', rate: 3, note: '3x on eligible travel' },
      { category: 'travel_general', rate: 3, note: '3x on eligible travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:usbank-altitude-connect': {
    network: 'visa',
    rewardCurrency: 'usb_points',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 5, channelConstraint: 'portal', note: '5x on prepaid hotels & car rentals via Altitude Rewards Center' },
      { category: 'flights', rate: 4, note: '4x on travel' },
      { category: 'hotels', rate: 4, note: '4x on travel' },
      { category: 'travel_general', rate: 4, note: '4x on travel' },
      {
        category: 'gas_ev',
        rate: 4,
        cap: { amountUsd: 1000, period: 'quarterly', scope: 'category', fallbackRate: 1 },
        note: '4x at gas stations & EV charging (up to $1,000/quarter)',
      },
      { category: 'dining', rate: 2, note: '2x on dining' },
      { category: 'groceries', rate: 2, note: '2x at grocery stores' },
      { category: 'streaming', rate: 2, note: '2x on streaming services' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:bofa-premium-rewards': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1.5,
    foreignTransactionFeePct: 0,
    relationshipBoostMax: 1.75,
    rules: [
      { category: 'dining', rate: 2, note: '2x on dining (up to 3.5% with BofA Rewards)' },
      { category: 'flights', rate: 2, note: '2x on travel (up to 3.5% with BofA Rewards)' },
      { category: 'hotels', rate: 2, note: '2x on travel (up to 3.5% with BofA Rewards)' },
      { category: 'travel_general', rate: 2, note: '2x on travel (up to 3.5% with BofA Rewards)' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:bofa-premium-rewards-elite': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1.5,
    foreignTransactionFeePct: 0,
    relationshipBoostMax: 1.75,
    rules: [
      { category: 'dining', rate: 2, note: '2x on dining (up to 3.5% with BofA Rewards)' },
      { category: 'flights', rate: 2, note: '2x on travel (up to 3.5% with BofA Rewards)' },
      { category: 'hotels', rate: 2, note: '2x on travel (up to 3.5% with BofA Rewards)' },
      { category: 'travel_general', rate: 2, note: '2x on travel (up to 3.5% with BofA Rewards)' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:wf-autograph-journey': {
    network: 'visa',
    rewardCurrency: 'wf_points',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'hotels', rate: 5, note: '5x on hotels' },
      { category: 'flights', rate: 4, note: '4x on airlines' },
      { category: 'travel_general', rate: 3, note: '3x on other travel' },
      { category: 'dining', rate: 3, note: '3x on restaurants' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:bilt-blue': {
    network: 'mastercard',
    rewardCurrency: 'bilt_points',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'rent_mortgage', rate: 1, note: '1x on rent/mortgage with zero transaction fee (per Bilt 2.0 terms)' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:bilt-obsidian': {
    network: 'mastercard',
    rewardCurrency: 'bilt_points',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'dining', rate: 3, note: '3x on dining' },
      { category: 'groceries', rate: 3, note: '3x on groceries' },
      { category: 'flights', rate: 2, note: '2x on travel' },
      { category: 'hotels', rate: 2, note: '2x on travel' },
      { category: 'travel_general', rate: 2, note: '2x on travel' },
      { category: 'rent_mortgage', rate: 1, note: '1x on rent/mortgage' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:bilt-palladium': {
    network: 'mastercard',
    rewardCurrency: 'bilt_points',
    rateType: 'points',
    baseRate: 2,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'rent_mortgage', rate: 1, note: '1x on rent/mortgage' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:atmos-summit': {
    network: 'visa',
    rewardCurrency: 'alaska_atmos',
    rateType: 'points',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    baseNote: 'Earns 3x on eligible foreign purchases & dining/travel.',
    rules: [
      { category: 'dining', rate: 3, note: '3x on dining' },
      { category: 'flights', rate: 3, note: '3x on eligible Alaska/Hawaiian & travel purchases' },
      { category: 'hotels', rate: 3, note: '3x on travel' },
      { category: 'travel_general', rate: 3, note: '3x on travel' },
    ],
    lastVerifiedAt: VERIFIED,
  },
  'card:robinhood-platinum': {
    network: 'visa',
    rewardCurrency: 'cashback',
    rateType: 'cashback',
    baseRate: 1,
    foreignTransactionFeePct: 0,
    rules: [
      { category: 'travel_portal', rate: 10, channelConstraint: 'portal', note: '10% on hotels & rental cars via Robinhood Travel' },
      { category: 'dining', rate: 5, note: '5% on dining' },
      { category: 'flights', rate: 5, note: '5% on direct flights' },
      { category: 'hotels', rate: 5, note: '5% on direct hotels' },
    ],
    lastVerifiedAt: VERIFIED,
  },
};

export function getCardEarnProfile(cardCatalogKey: string): CardEarnProfile | undefined {
  return CARD_EARN_PROFILES[cardCatalogKey];
}
