// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
export type SearchableBenefit = {
  category: string;
  description: string;
  maxAmount: number | null;
};

export type SearchableCard = {
  id: string;
  name: string;
  issuer: string;
  annualFee: number;
  imageUrl?: string | null;
  benefits: SearchableBenefit[];
};

export type CardWithBenefits = SearchableCard;

export interface SearchResult<TCard extends SearchableCard = SearchableCard> {
  card: TCard;
  score: number;
  matchedFields: string[];
}

const ISSUER_ALIASES: Record<string, string[]> = {
  'american express': ['amex', 'ae'],
  'bank of america': ['boa', 'bofa'],
  'jp morgan chase': ['chase', 'jpm'],
  'jpmorgan chase': ['chase', 'jpm'],
  'capital one': ['cap1', 'capital1'],
  'wells fargo': ['wf'],
  'citi': ['citibank', 'citicorp'],
  'us bank': ['usb', 'us bancorp'],
  'synchrony': ['synchrony bank'],
  'barclays': ['barclaycard'],
};

const BENEFIT_ALIASES: Record<string, string[]> = {
  'travel': ['trip', 'flights', 'airlines', 'hotels', 'airline', 'hotel'],
  'dining': ['food', 'restaurants', 'eating', 'restaurant'],
  'food delivery': ['delivery', 'doordash', 'grubhub', 'uber eats', 'instacart'],
  'grocery': ['groceries', 'supermarket', 'food shopping', 'instacart'],
  'entertainment': ['streaming', 'netflix', 'hulu', 'disney', 'subscription', 'digital entertainment'],
  'transportation': ['rideshare', 'uber', 'lyft', 'taxi', 'rideshare credit'],
  'shopping': ['retail', 'saks', 'stores'],
  'wellness': ['fitness', 'gym', 'equinox', 'health'],
  'membership': ['walmart', 'costco', 'memberships'],
  'electronics': ['dell', 'tech', 'technology', 'computers'],
  'utilities': ['wireless', 'phone', 'cellular', 'mobile'],
  'business services': ['business', 'indeed', 'services'],
  'software': ['adobe', 'apps', 'applications'],
  'statement credit': ['cashback', 'cash back', 'cash reward', 'credit'],
};

function normalizeString(str: string): string {
  return str.toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function calculateSimilarity(str1: string, str2: string): number {
  const norm1 = normalizeString(str1);
  const norm2 = normalizeString(str2);
  
  if (norm1 === norm2) return 100;
  
  if (norm1.includes(norm2) || norm2.includes(norm1)) return 80;
  
  const words1 = norm1.split(' ');
  const words2 = norm2.split(' ');
  let matchingWords = 0;
  
  for (const word1 of words1) {
    for (const word2 of words2) {
      if (word1 === word2 || word1.includes(word2) || word2.includes(word1)) {
        matchingWords++;
        break;
      }
    }
  }
  
  const wordMatchRatio = matchingWords / Math.max(words1.length, words2.length);
  return wordMatchRatio * 60;
}

function matchesAlias(searchTerm: string, text: string, aliases: Record<string, string[]>): boolean {
  const normalizedText = normalizeString(text);
  const normalizedSearch = normalizeString(searchTerm);
  
  if (normalizedText.includes(normalizedSearch) || normalizedSearch.includes(normalizedText)) {
    return true;
  }
  
  for (const [key, aliasArray] of Object.entries(aliases)) {
    if (normalizedText.includes(key)) {
      return aliasArray.some(alias => 
        alias.includes(normalizedSearch) || normalizedSearch.includes(alias)
      );
    }
  }
  
  return false;
}

export function searchCards<TCard extends SearchableCard>(cards: TCard[], searchTerm: string): SearchResult<TCard>[] {
  if (!searchTerm.trim()) {
    return cards.map(card => ({
      card,
      score: 0,
      matchedFields: []
    }));
  }

  const results: SearchResult<TCard>[] = [];
  const normalizedSearch = normalizeString(searchTerm);

  for (const card of cards) {
    let totalScore = 0;
    const matchedFields: string[] = [];

    const nameScore = calculateSimilarity(card.name, searchTerm);
    if (nameScore > 30) {
      totalScore += nameScore * 3;
      matchedFields.push('name');
    }

    const issuerScore = calculateSimilarity(card.issuer, searchTerm);
    if (issuerScore > 30 || matchesAlias(searchTerm, card.issuer, ISSUER_ALIASES)) {
      totalScore += Math.max(issuerScore, 50) * 2;
      matchedFields.push('issuer');
    }

    const feeStr = card.annualFee.toString();
    if (feeStr.includes(normalizedSearch.replace(/\D/g, '')) && normalizedSearch.replace(/\D/g, '')) {
      totalScore += 40;
      matchedFields.push('annual fee');
    }
    
    if (normalizedSearch.includes('no annual fee') || normalizedSearch.includes('no fee')) {
      if (card.annualFee === 0) {
        totalScore += 80;
        matchedFields.push('annual fee');
      }
    }

    for (const benefit of card.benefits) {
      const benefitScore = calculateSimilarity(benefit.description, searchTerm);
      if (benefitScore > 20) {
        totalScore += benefitScore * 0.8;
        matchedFields.push('benefit');
      }
      
      if ((normalizedSearch.includes('cashback') || normalizedSearch.includes('cash back')) && 
          normalizeString(benefit.description).includes('credit')) {
        totalScore += 50;
        matchedFields.push('benefit');
      }

      const categoryScore = calculateSimilarity(benefit.category, searchTerm);
      if (categoryScore > 20 || matchesAlias(searchTerm, benefit.category, BENEFIT_ALIASES)) {
        totalScore += Math.max(categoryScore, 40) * 1.2;
        matchedFields.push('category');
      }
    }

    if (totalScore > 10) {
      results.push({
        card,
        score: totalScore,
        matchedFields: Array.from(new Set(matchedFields))
      });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}
