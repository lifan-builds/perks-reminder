// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
type BenefitForUsageMatch = {
  category: string;
  description: string;
  cardName?: string | null;
};

function includesAny(value: string, terms: string[]): boolean {
  return terms.some((term) => value.includes(term));
}

export function inferBenefitUsageWaySlug(benefit: BenefitForUsageMatch): string {
  const text = `${benefit.category} ${benefit.description}`.toLowerCase();
  const cardName = benefit.cardName?.toLowerCase() ?? '';

  if (includesAny(text, ['global entry', 'tsa precheck', 'security screening'])) {
    return 'security-screening-credits';
  }

  if (includesAny(text, ['inkind'])) return 'inkind-dining-credit';
  if (includesAny(text, ['turo'])) return 'turo-rental-credit';
  if (includesAny(text, ['dunkin'])) return 'amex-gold-dunkin-credit';
  if (includesAny(text, ['resy'])) return 'resy-toast-gift-cards';
  if (includesAny(text, ['uber one'])) return 'uber-one-credit';
  if (includesAny(text, ['blacklane'])) return 'blacklane-credit';
  if (includesAny(text, ['bilt cash'])) return 'statement-credits';

  // Lounge terms can mention restaurants solely to exclude them.
  if (text.includes('priority pass')) return 'membership-credits';

  if (cardName.includes('robinhood platinum')) {
    if (includesAny(text, ['doordash'])) return 'delivery-grocery-credits';
    return 'robinhood-platinum-credits';
  }

  if (includesAny(text, ['uber cash', 'lyft', 'rideshare', 'waymo'])) return 'rideshare-credits';

  if (cardName.includes('marriott bonvoy brilliant') && includesAny(text, ['dining credit', 'restaurant'])) {
    return 'brilliant-doordash-amazon-gift-card';
  }

  // DoorDash promos mention restaurant as one redemption lane. Match the merchant first so they do not fall through to CSR Exclusive Tables dining.
  if (includesAny(text, ['doordash'])) return 'delivery-grocery-credits';

  if (cardName.includes('american express business gold') && includesAny(text, ['flexible business', 'office supply'])) {
    return 'business-gold-office-supply-gift-cards';
  }

  if (
    includesAny(text, ['fine dining', 'exclusive tables'])
    || (cardName.includes('sapphire reserve') && includesAny(text, ['dining credit', 'restaurant']))
  ) {
    return 'chase-fine-dining-credit';
  }

  if (cardName.includes('ihg') && includesAny(text, ['food & beverage', 'airline statement', 'expensify'])) {
    return 'ihg-food-and-airline-credits';
  }

  if (includesAny(text, ['dining credit'])) {
    return 'dining-credits';
  }

  if (includesAny(text, ['doordash', 'instacart', 'grubhub', 'home chef', 'meal delivery'])) {
    return 'delivery-grocery-credits';
  }

  if (includesAny(text, ['restaurant'])) {
    return 'dining-credits';
  }

  if (includesAny(text, ['southwest annual travel', 'southwest flight discount'])) return 'southwest-travel-credit';
  if (includesAny(text, ['trueblue travel', 'jetblue vacations'])) return 'jetblue-travel-credits';
  if (includesAny(text, ['u.s. bank travel center'])) return 'usbank-altitude-travel-credit';
  if (includesAny(text, ['onekeycash']) || (includesAny(cardName, ['autograph journey', 'premier autograph']) && includesAny(text, ['airline']))) {
    return 'wells-fargo-travel-credits';
  }
  if (includesAny(text, ['air canada', 'reward flight statement credit'])) return 'air-canada-avios-flight-credits';

  if (cardName.includes('wyndham') && includesAny(text, ['wyndham hotel', 'streaming', 'wholesale', 'accounting', 'insider'])) {
    return 'wyndham-earner-credits';
  }

  if (
    (cardName.includes('premium rewards') || cardName.includes('penfed pathfinder'))
    && includesAny(text, ['airline', 'air ancillary', 'lifestyle'])
  ) {
    return 'bofa-airline-lifestyle-credits';
  }

  if (cardName.includes('aspire') && includesAny(text, ['flight credit'])) {
    return 'amex-airline-gift-cards';
  }

  if (includesAny(text, ['airline fee', 'airline statement credit', 'flight credit', 'farelock', 'inflight credit', 'flight discount'])) {
    return 'airline-fee-credits';
  }

  if (
    includesAny(text, ['fhr', 'thc', 'lodging credit'])
    || (cardName.includes('platinum') && !cardName.includes('delta') && includesAny(text, ['hotel credit']))
  ) {
    return 'amex-fhr-thc-hotel-credit';
  }
  if (includesAny(text, ['the edit'])) return 'chase-the-edit-hotel-credit';
  if (includesAny(text, ['hilton resort', 'hilton credit', 'hilton properties', 'waldorf astoria'])) return 'hilton-property-credits';
  if (includesAny(text, ['delta stays'])) return 'delta-stays-credit';
  if (includesAny(text, ['citi travel', 'annual hotel benefit'])) return 'citi-travel-hotel-benefit';
  if (includesAny(text, ['renowned hotels', 'united hotels', 'united travel', 'united travelbank', 'united purchase', 'avis', 'budget', 'jsx'])) {
    return 'united-hotel-travel-credits';
  }
  if (cardName.includes('sapphire reserve') && benefit.description.trim().toLowerCase() === '$300 annual travel credit') {
    return 'statement-credits';
  }
  if (includesAny(text, ['travel portal', 'capital one travel', 'capital one business travel', 'hsbc travel', 'chase travel hotel', 'travel bookings', 'travel credit', 'vacations credit'])) {
    return 'travel-portal-credits';
  }

  if (includesAny(text, ['hotel', 'hyatt'])) {
    return 'hotel-credits';
  }

  if (includesAny(text, ['saks'])) return 'saks-credit';
  if (includesAny(text, ['lululemon'])) return 'lululemon-credit';
  if (includesAny(text, ['splurge'])) return 'citi-splurge-credit';
  if (includesAny(text, ['curated gift card', 'giftcards.com', 'wholesale membership'])) return 'shopping-credits';

  if (includesAny(text, [
    'dell', 'adobe', 'indeed', 'wireless', 'fedex', 'ups.com', 'office supply',
    'openai', 'chatgpt', 'one ap', 'flexible business', 'squarespace',
    'google workspace', 'ziprecruiter', 'zo membership', 'tishman speyer',
    'software & advertising', 'accounting software', 'melio', 'annual fee refund',
  ])) {
    return 'business-service-credits';
  }

  if (includesAny(text, ['stubhub'])) return 'stubhub-credit';
  if (includesAny(text, ['entertainment', 'apple subscriptions', 'apple tv', 'disney', 'peacock', 'fox one', 'streaming'])) {
    return 'entertainment-credits';
  }

  if (includesAny(text, ['clear'])) return 'clear-credit';
  if (includesAny(text, ['oura'])) return 'oura-credit';
  if (includesAny(text, ['walmart+', 'peloton', 'united club', 'admirals club', 'equinox', 'alaska lounge+'])) {
    return 'membership-credits';
  }

  if (includesAny(text, [
    'free night', 'companion', 'anniversary', 'earlybird', 'upgraded boarding',
    'lounge pass', 'lounge passes', 'elite status', 'points boost', 'quarterly categories',
    'self-select', '6% retailers', '5% cash back on top eligible', 'costco cash back',
    'mqd', 'room rate discount', 'travel delay', 'travel together', 'eupgrade',
    'club level upgrade', 'earned choice', 'better together', 'wi-fi pass',
  ])) {
    return 'benefit-checklist';
  }

  return 'statement-credits';
}
