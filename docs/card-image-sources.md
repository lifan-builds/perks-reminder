# Card Image Sources

All images in `public/images/cards/` are deterministic studio art rendered by `npm run card-art:generate` (`src/lib/__tests__/card-art.test.ts` rejects any non-`studio-generated` manifest entry; never commit issuer artwork). Verify clean renders with `npm run card-art:generate -- --check`.

## Adding a card

1. Set `imageUrl: '/images/cards/<catalogKey slug>.png'` (transparent corners) in `src/lib/static-catalog.ts`.
2. Map its `catalogKey` in `FAMILY_BY_CARD` inside `scripts/generate-card-art.mjs`.
3. Run `npm run card-art:generate` and `node scripts/download-card-image.js --validate all`.

## Legacy aliases

`scripts/card-art-legacy-aliases.json` regenerates flattened `.jpg` aliases for cards whose production DB rows may still hold pre-PNG paths. Remove an alias once production no longer references it.
