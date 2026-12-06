// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import { useEffect } from 'react';
import { getDefaultCatalogIndex } from '@perks-reminder/core';

interface WebMcpSearchArgs {
  query?: string;
  issuer?: string;
  cardCatalogKey?: string;
}

interface WebMcpToolDescriptor {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: {
    readOnlyHint?: boolean;
  };
  execute: (args?: WebMcpSearchArgs) => Promise<unknown> | unknown;
}

interface DocumentModelContext {
  registerTool?: (tool: WebMcpToolDescriptor) => void | (() => void);
  unregisterTool?: (name: string) => void;
}

/**
 * Progressive WebMCP enhancement.
 * Feature-detects `document.modelContext` and registers a read-only catalog
 * lookup tool backed solely by the static `@perks-reminder/core` index.
 * Strictly a safe no-op in browsers without WebMCP support.
 */
export default function WebMcpCatalogBridge() {
  useEffect(() => {
    if (typeof document === 'undefined' || !('modelContext' in document)) {
      return;
    }

    const modelContext = (
      document as Document & { modelContext?: DocumentModelContext }
    ).modelContext;

    if (!modelContext || typeof modelContext.registerTool !== 'function') {
      return;
    }

    let dispose: void | (() => void);

    try {
      dispose = modelContext.registerTool({
        name: 'search_perks_catalog',
        description:
          'Read-only lookup across the static Perks Reminder credit card catalog (45 cards, 166 statement credits, and annual fees).',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Free-text query matching card name, issuer, or benefit.',
            },
            issuer: {
              type: 'string',
              description: 'Issuer filter such as American Express, Chase, or Capital One.',
            },
            cardCatalogKey: {
              type: 'string',
              description: 'Exact immutable card catalog key (e.g. card:american-express-platinum-card).',
            },
          },
          additionalProperties: false,
        },
        annotations: {
          readOnlyHint: true,
        },
        execute: (rawArgs?: WebMcpSearchArgs) => {
          const args = rawArgs ?? {};
          const index = getDefaultCatalogIndex();
          const cards = index.listCards({
            query: typeof args.query === 'string' ? args.query : undefined,
            issuer: typeof args.issuer === 'string' ? args.issuer : undefined,
            cardCatalogKey:
              typeof args.cardCatalogKey === 'string' ? args.cardCatalogKey : undefined,
          });
          return {
            catalogVersion: index.version,
            totalMatches: cards.length,
            cards: cards.map((card) => ({
              cardCatalogKey: card.catalogKey,
              name: card.name,
              issuer: card.issuer,
              annualFee: card.annualFee,
              benefits: card.benefits.map((benefit) => ({
                benefitCatalogKey: benefit.catalogKey,
                description: benefit.description,
                category: benefit.category,
                maxAmount: benefit.maxAmount,
                frequency: benefit.frequency,
              })),
            })),
          };
        },
      });
    } catch {
      return;
    }

    return () => {
      try {
        if (typeof dispose === 'function') {
          dispose();
        } else if (typeof modelContext.unregisterTool === 'function') {
          modelContext.unregisterTool('search_perks_catalog');
        }
      } catch {
        // Ignore cleanup errors on experimental WebMCP surfaces.
      }
    };
  }, []);

  return null;
}
