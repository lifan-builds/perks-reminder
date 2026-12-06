// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
import { normalizePlayerLabel } from './household-players.js';

interface CardForDisplay {
  id: string;
  name: string;
  issuer: string;
  lastFourDigits?: string | null;
  nickname?: string | null;
  playerLabel?: string | null;
}

export function isAmexCard(issuer: string): boolean {
  const normalized = issuer.trim().toLowerCase();
  return normalized === 'american express' || normalized === 'amex';
}

export function validateCardDigits(digits: string, issuer: string): { valid: boolean, error?: string } {
  if (!digits || !digits.trim()) return { valid: true };
  
  const trimmed = digits.trim();
  const isAmex = isAmexCard(issuer);
  
  if (isAmex) {
    if ((trimmed.length === 4 || trimmed.length === 5) && /^\d{4,5}$/.test(trimmed)) {
      return { valid: true };
    }
    return { valid: false, error: 'AMEX cards require 4 or 5 digits.' };
  } else {
    if (trimmed.length === 4 && /^\d{4}$/.test(trimmed)) {
      return { valid: true };
    }
    return { valid: false, error: 'Last digits must be exactly 4 numeric digits.' };
  }
}

export function generateCardDisplayNames<T extends CardForDisplay>(
  cards: T[]
): (T & { displayName: string })[] {
  const cardCounts: { [key: string]: number } = {};
  const playerCardCounts: { [key: string]: number } = {};
  cards.forEach(card => {
    const cardKey = `${card.name}-${card.issuer}`;
    cardCounts[cardKey] = (cardCounts[cardKey] || 0) + 1;
    const player = normalizePlayerLabel(card.playerLabel);
    if (player) {
      const playerKey = `${cardKey}-${player.toLowerCase()}`;
      playerCardCounts[playerKey] = (playerCardCounts[playerKey] || 0) + 1;
    }
  });

  const cardIndices: { [key: string]: number } = {};

  return cards.map(card => {
    const cardKey = `${card.name}-${card.issuer}`;
    const explicitPlayer = normalizePlayerLabel(card.playerLabel);
    let displayName = card.name;

    if (card.nickname && card.nickname.trim()) {
      const trimmedNickname = card.nickname.trim();
      if (explicitPlayer && !trimmedNickname.toLowerCase().includes(explicitPlayer.toLowerCase())) {
        displayName = `${trimmedNickname} (${explicitPlayer})`;
      } else {
        displayName = trimmedNickname;
      }
    } else if (explicitPlayer) {
      const digits = card.lastFourDigits?.trim();
      if (digits && cardCounts[cardKey] > 1) {
        const mask = '•'.repeat(digits.length);
        displayName = `${card.name} (${explicitPlayer} · ${mask}${digits})`;
      } else if (playerCardCounts[`${cardKey}-${explicitPlayer.toLowerCase()}`] > 1) {
        const playerKey = `${cardKey}-${explicitPlayer.toLowerCase()}`;
        cardIndices[playerKey] = (cardIndices[playerKey] || 0) + 1;
        displayName = `${card.name} (${explicitPlayer} #${cardIndices[playerKey]})`;
      } else {
        displayName = `${card.name} (${explicitPlayer})`;
      }
    }
    else if (cardCounts[cardKey] > 1) {
      if (card.lastFourDigits && card.lastFourDigits.trim()) {
        const length = card.lastFourDigits.length;
        const mask = '•'.repeat(length);
        displayName = `${card.name} (${mask}${card.lastFourDigits})`;
      } else {
        cardIndices[cardKey] = (cardIndices[cardKey] || 0) + 1;
        displayName = `${card.name} #${cardIndices[cardKey]}`;
      }
    }

    return {
      ...card,
      displayName,
    };
  });
}

export function createCardDisplayNameMap<T extends CardForDisplay>(
  cards: T[]
): Map<string, string> {
  const cardsWithDisplayNames = generateCardDisplayNames(cards);
  return new Map(
    cardsWithDisplayNames.map(card => [card.id, card.displayName])
  );
} 